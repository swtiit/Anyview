// Nightly backup, run by cron while the server keeps running: a complete copy in <DATA_DIR>/backups/<date>, 14 kept.
// Page bodies are hard links, so a copy only takes the space of what changed since. To restore, stop the server and put
// anyview.db and pages/ of one copy back into <DATA_DIR> (without the old anyview.db-wal and -shm).
// Order matters: database, then live files, then trash. Whatever the copied database points at is in one of the two.
import { linkSync, mkdirSync, readdirSync, renameSync, rmSync, statfsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const KEEP = 14; // days; quy-dinh.html promises no more than this

// With less than `minFree` bytes left on the disk the oldest copies go early, but never the last three.
export function snapshot(dataDir, { now = new Date(), minFree = 0 } = {}) {
  const all = path.join(dataDir, "backups"), out = path.join(all, "partial"), pages = path.join(dataDir, "pages");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(path.join(out, "pages/p"), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "anyview.db"));
  db.exec("PRAGMA busy_timeout = 10000");
  db.prepare("VACUUM INTO ?").run(path.join(out, "anyview.db"));
  db.close();
  const link = (d) => {
    for (const f of readdirSync(path.join(pages, d))) {
      try { linkSync(path.join(pages, d, f), path.join(out, "pages/p", f)); } // bodies never change, so a hard link is a copy
      catch (e) { if (e.code !== "ENOENT" && e.code !== "EEXIST") throw e; }
    }
  };
  link("p");
  link("trash");
  const copy = new DatabaseSync(path.join(out, "anyview.db"));
  const have = new Set(readdirSync(path.join(out, "pages/p")));
  const rows = copy.prepare("SELECT COALESCE(body_key, 'p/' || id) AS k FROM pages UNION ALL SELECT body_key FROM page_versions").all();
  const ok = copy.prepare("PRAGMA integrity_check").get().integrity_check === "ok";
  copy.close();
  const missing = rows.filter((r) => !have.has(r.k.slice(2))).map((r) => r.k);
  for (const r of rows) have.delete(r.k.slice(2));
  for (const f of have) rmSync(path.join(out, "pages/p", f)); // from trash/, and deleted before the database was copied
  const result = { out, ok: ok && !missing.length, pages: rows.length, missing };
  if (!result.ok) return result; // stays as "partial", and the older copies stay too
  result.out = path.join(all, now.toISOString().slice(0, 10));
  rmSync(result.out, { recursive: true, force: true });
  renameSync(out, result.out);
  const oldest = new Date(now - KEEP * 86400_000).toISOString().slice(0, 10);
  const copies = readdirSync(all).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort();
  const full = () => { const s = statfsSync(dataDir); return s.bavail * s.bsize < minFree; };
  while (copies.length > 1 && (copies[0] <= oldest || (copies.length > 3 && full()))) rmSync(path.join(all, copies.shift()), { recursive: true, force: true });
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Twice what files.js keeps free, so copies are dropped long before it has to refuse uploads.
  const r = snapshot(process.env.DATA_DIR, { minFree: Number(process.env.MIN_FREE_GB || 5) * 2 * 1024 ** 3 });
  console.log(new Date().toISOString(), r.ok ? `sao lưu xong ${r.pages} file -> ${r.out}` : `SAO LƯU HỎNG, thiếu ${r.missing.length} file: ${r.missing.join(" ")}`);
  if (!r.ok) process.exit(1);
}
