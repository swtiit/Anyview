// The slice of R2's API the workers use, as files in a folder. A page body is written once under its own key and
// never changed, so a reader or a backup never sees half of one.
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { open, rename, rm, statfs, utimes } from "node:fs/promises";
import path from "node:path";

const KEY = /^p\/[a-z0-9-]{1,64}$/;
const full = () => Object.assign(new Error("đĩa sắp đầy, không nhận thêm file"), { status: 507 });

export class Bucket {
  // The disk is shared with other apps: stop taking files while `minFree` bytes are still left on it.
  constructor(dir, minFree) {
    this.dir = dir;
    this.minFree = minFree;
    for (const d of ["p", "tmp", "trash"]) mkdirSync(path.join(dir, d), { recursive: true });
  }
  path(key) {
    if (!KEY.test(key)) throw new Error(`bad key: ${key}`);
    return path.join(this.dir, key);
  }
  async get(key) {
    let fh;
    try { fh = await open(this.path(key)); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
    const { size } = await fh.stat();
    // Not Readable.toWeb(): when a visitor leaves at the wrong moment that throws where nothing can catch it, and the
    // whole server goes down.
    const body = new ReadableStream({
      async pull(ctl) {
        try {
          const buf = new Uint8Array(64 * 1024), { bytesRead } = await fh.read(buf, 0, buf.length, null);
          if (bytesRead) return ctl.enqueue(buf.subarray(0, bytesRead));
        } catch (e) { await fh.close(); throw e; }
        await fh.close();
        ctl.close();
      },
      cancel: () => fh.close(),
    }, { highWaterMark: 0 });
    return { size, body };
  }
  // `data` is bytes, or a stream: that one goes to disk piece by piece, so many uploads at once don't pile up in memory.
  async put(key, data) {
    const to = this.path(key), tmp = path.join(this.dir, "tmp", randomUUID());
    const disk = await statfs(this.dir);
    if (disk.bavail * disk.bsize < this.minFree) throw full();
    let size;
    try {
      const fh = await open(tmp, "wx", 0o600);
      try {
        await fh.writeFile(data instanceof ReadableStream ? data : new Uint8Array(data));
        await fh.sync();
        ({ size } = await fh.stat());
      } finally { await fh.close(); }
      await rename(tmp, to);
    } catch (e) { await rm(tmp, { force: true }); throw e.code === "ENOSPC" ? full() : e; }
    return { size };
  }
  keys() { return readdirSync(path.join(this.dir, "p")).map((f) => `p/${f}`); }
  // Deleted bodies wait in trash/ for an hour: a backup copies the database first and the files after, and a file deleted
  // in between must still be there to copy.
  async delete(keys) {
    for (const k of [].concat(keys)) {
      const to = path.join(this.dir, "trash", path.basename(this.path(k)));
      try { await rename(this.path(k), to); await utimes(to, new Date(), new Date()); } catch (e) { if (e.code !== "ENOENT") throw e; }
    }
  }
  sweep(olderThan = 3600_000) {
    for (const d of ["trash", "tmp"]) for (const f of readdirSync(path.join(this.dir, d))) {
      const full = path.join(this.dir, d, f);
      if (statSync(full).mtimeMs < Date.now() - olderThan) rmSync(full, { force: true });
    }
  }
}
