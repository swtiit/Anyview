// Runs both workers in one Node process, for a server of our own: the handlers in admin/ and xem/ are used unchanged,
// with SQLite in place of D1 and a folder in place of R2. Which one answers depends on the Host header.
// Env: APP_ORIGIN, VIEW_ORIGIN (public https:// addresses, two different hosts), DATA_DIR, PORT, MIN_FREE_GB, and the
// workers' own secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET, OWNER_EMAILS, VIEW_SECRET.
import http from "node:http";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { constants, createBrotliCompress, createGzip } from "node:zlib";
import admin from "../admin/src/index.js";
import xem from "../xem/src/index.js";
import { pickLang } from "../shared/lang.js";
import { MAX_BYTES } from "../shared/lib.js";
import { assets } from "./assets.js";
import { Database } from "./d1.js";
import { Bucket } from "./files.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
// For the few answers given before a request reaches either worker.
const say = (req, vi, en) => (pickLang(req.headers.cookie, req.headers["accept-language"]) === "en" ? en : vi);
const SMALL_BODY = 64 * 1024; // everything but a page upload
const MCP_BODY = 3 * 1024 * 1024; // an AI agent's call, with the page's HTML inside

export function createApp(env) {
  for (const k of ["APP_ORIGIN", "VIEW_ORIGIN", "SESSION_SECRET", "VIEW_SECRET"]) if (!env[k]) throw new Error(`Thiếu biến môi trường ${k}`);
  const appUrl = new URL(env.APP_ORIGIN), viewUrl = new URL(env.VIEW_ORIGIN);
  // Uploaded pages on the app's own host could act as whoever is signed in.
  if (appUrl.host === viewUrl.host) throw new Error("APP_ORIGIN và VIEW_ORIGIN phải là hai host khác nhau");
  const dataDir = env.DATA_DIR || path.join(root, "data");
  mkdirSync(dataDir, { recursive: true });
  const DB = new Database(path.join(dataDir, "anyview.db"));
  const migrated = DB.migrate(path.join(root, "admin/migrations"));
  if (migrated.length) console.log("migrations:", migrated.join(", "));
  const PAGES = new Bucket(path.join(dataDir, "pages"), Number(env.MIN_FREE_GB || 5) * 1024 ** 3);

  // Views are collected here and written together every few seconds: a write per view would wait for the disk each time.
  const views = new Map();
  const countView = (id) => { const v = views.get(id) || { n: 0 }; v.n++; v.at = Date.now(); views.set(id, v); };
  const flushViews = () => {
    if (!views.size) return;
    const seen = [...views];
    views.clear();
    const st = DB.raw.prepare("UPDATE pages SET views = views + ?, last_view_at = ? WHERE id = ?");
    DB.transaction(() => { for (const [id, v] of seen) st.run(v.n, v.at, id); });
  };

  const pick = (...keys) => Object.fromEntries(keys.map((k) => [k, env[k]]));
  const sites = {
    [appUrl.host]: { origin: appUrl.origin, worker: admin, env: { DB, PAGES, ASSETS: assets(path.join(root, "admin/public"), { spa: true }), VIEW_ORIGIN: viewUrl.origin, ...pick("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "SESSION_SECRET", "OWNER_EMAILS", "DEV_LOGIN") } },
    [viewUrl.host]: { origin: viewUrl.origin, worker: xem, env: { DB, PAGES, ASSETS: assets(path.join(root, "xem/public")), APP_ORIGIN: appUrl.origin, countView, ...pick("VIEW_SECRET") } },
  };

  // A crash between deleting a page and lowering the counters would leave them off for good, so count again at start.
  // An account is charged for its pages, the store for their earlier versions too.
  DB.transaction(() => DB.raw.exec(`UPDATE usage SET bytes = 0, pages = 0;
    INSERT INTO usage (user_id, bytes, pages) SELECT owner_id, SUM(size), COUNT(*) FROM pages WHERE true GROUP BY owner_id
      ON CONFLICT (user_id) DO UPDATE SET bytes = excluded.bytes, pages = excluded.pages;
    UPDATE totals SET bytes = (SELECT COALESCE(SUM(size), 0) FROM pages) + (SELECT COALESCE(SUM(size), 0) FROM page_versions) WHERE id = 1;`));
  // A crash between writing a file and its row leaves a file nobody points at. More than a few of those means this is not
  // the database the files belong to (half a restore, say), and then nothing is touched.
  const known = new Set(DB.raw.prepare("SELECT COALESCE(body_key, 'p/' || id) AS k FROM pages UNION SELECT body_key FROM page_versions").all().map((r) => r.k));
  const onDisk = new Set(PAGES.keys());
  const lost = [...onDisk].filter((k) => !known.has(k)), gone = [...known].filter((k) => !onDisk.has(k));
  if (gone.length) console.error(`THIẾU ${gone.length} file mà cơ sở dữ liệu có ghi: ${gone.slice(0, 20).join(" ")}`);
  if (lost.length > Math.max(20, known.size / 10)) console.error(`${lost.length} file không thuộc trang nào, nhiều bất thường nên để nguyên. Kiểm tra lại cơ sở dữ liệu.`);
  else if (lost.length) PAGES.delete(lost).then(() => console.log(`dọn ${lost.length} file không thuộc trang nào`), (e) => console.error(e));

  // Counters nobody reads any more.
  const sweep = () => {
    DB.raw.prepare("DELETE FROM attempts WHERE window_start < ?").run(Date.now() - 86400_000);
    DB.raw.prepare("DELETE FROM upload_days WHERE day < ?").run(new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10));
    PAGES.sweep();
  };
  sweep();
  // Outside a request nothing catches an exception, and an uncaught one stops the server.
  const every = (ms, fn) => setInterval(() => { try { fn(); } catch (e) { console.error(e); } }, ms).unref();
  const timers = [every(3600_000, sweep), every(3000, flushViews)];

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (!["ERR_STREAM_PREMATURE_CLOSE", "ECONNRESET", "ABORT_ERR"].includes(e?.code)) console.error(e);
      if (res.headersSent) res.destroy(); else plain(res, 500, say(req, "Máy chủ gặp lỗi.", "Something went wrong on the server."));
    });
  });
  // Longer than the proxy in front keeps its connections (Traefik: 90 s). The other way round, it now and then sends an
  // upload down a connection this side is just closing, and the person gets a 502.
  server.keepAliveTimeout = 95_000;

  async function handle(req, res) {
    if (req.url === "/up") { DB.raw.prepare("SELECT 1").get(); return plain(res, 200, "ok"); }
    const site = sites[(req.headers.host || "").toLowerCase()];
    if (!site || !req.url.startsWith("/")) return plain(res, 404, say(req, "Không có trang này.", "There is no such page."));
    // Cloudflare says how the visitor connected; the tunnel itself always arrives as plain http.
    if (site.origin.startsWith("https:") && /"scheme":\s*"http"/.test(req.headers["cf-visitor"] || "")) {
      res.writeHead(301, { location: site.origin + req.url }).end();
      return;
    }
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const at = req.url.split("?")[0];
    const upload = site.worker === admin && (req.method === "POST" ? at === "/api/pages" : req.method === "PUT" && /^\/api\/pages\/[^/]+$/.test(at));
    const max = upload ? MAX_BYTES : site.worker === admin && at === "/mcp" ? MCP_BODY : SMALL_BODY;
    if (hasBody && Number(req.headers["content-length"] || 0) > max) {
      await discard(req);
      res.setHeader("content-type", "application/json; charset=utf-8");
      res.writeHead(413).end(JSON.stringify({ error: upload ? say(req, "File vượt giới hạn 10 MB.", "The file is over the 10 MB limit.") : say(req, "Yêu cầu quá lớn.", "The request is too large.") }));
      return;
    }
    const headers = new Headers();
    for (let i = 0; i < req.rawHeaders.length; i += 2) headers.append(req.rawHeaders[i], req.rawHeaders[i + 1]);
    const body = hasBody ? lazyBody(req, max) : undefined;
    const request = new Request(site.origin + req.url, { method: req.method, headers, body, duplex: hasBody ? "half" : undefined });
    const ctx = { waitUntil: (p) => { Promise.resolve(p).catch((e) => console.error(e)); } };
    const out = await site.worker.fetch(request, site.env, ctx);
    if (hasBody) await discard(req);
    await send(req, res, out);
  }

  const close = async () => {
    timers.forEach(clearInterval);
    await new Promise((r) => { server.close(r); server.closeIdleConnections(); });
    flushViews();
    DB.close();
  };
  return { server, DB, PAGES, flushViews, close };
}

// Reads nothing until the handler asks, so a request that is refused never gets its body into memory. See discard().
// The size is checked again here: a chunked request doesn't announce it. `status` tells the handler what to answer.
function lazyBody(req, max) {
  let it, n = 0;
  return new ReadableStream({
    async pull(ctl) {
      it ??= req[Symbol.asyncIterator]();
      const stop = (status, why) => ctl.error(Object.assign(new Error(why), { status }));
      let next;
      try { next = await it.next(); } catch { return stop(400, "the sender left"); }
      const { done, value } = next;
      if (done) return ctl.close();
      if ((n += value.length) > max) return stop(413, "request body too large");
      ctl.enqueue(new Uint8Array(value));
    },
  }, { highWaterMark: 0 });
}

// Reads away what the handler left of the body before answering. A browser still busy sending when the connection
// closes reports a network error instead of showing the answer ("file quá lớn", "chưa đăng nhập").
const DISCARD_MAX = 100 * 1024 * 1024; // the most Cloudflare lets through
async function discard(req) {
  if (req.readableEnded || req.destroyed) return;
  let n = 0;
  for await (const chunk of req) if ((n += chunk.length) > DISCARD_MAX) break; // break closes the connection
}

function plain(res, status, text) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(text);
}

const COMPRESSIBLE = /^(text\/|application\/(json|javascript)|image\/svg)/;
async function send(req, res, out) {
  const h = new Headers(out.headers); // a copy: Response.redirect() makes its headers read-only
  // Cloudflare would otherwise rewrite e-mail addresses and add scripts to people's pages. It also stops Cloudflare
  // from compressing, so that happens here.
  if ((h.get("content-type") || "").startsWith("text/html")) h.set("cache-control", [h.get("cache-control"), "no-transform"].filter(Boolean).join(", "));
  let stream = out.body && req.method !== "HEAD" ? Readable.fromWeb(out.body) : null;
  if (!stream) out.body?.cancel().catch(() => {});
  let zip = null;
  if (!h.has("content-encoding") && COMPRESSIBLE.test(h.get("content-type") || "")) {
    h.append("vary", "accept-encoding");
    const accept = req.headers["accept-encoding"] || "";
    const enc = /\bbr\b/.test(accept) ? "br" : /\bgzip\b/.test(accept) ? "gzip" : null;
    if (enc && stream) {
      h.set("content-encoding", enc);
      h.delete("content-length");
      zip = enc === "br" ? createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }) : createGzip({ level: 6 });
    }
  }
  for (const [k, v] of h) if (k !== "set-cookie") res.setHeader(k, v);
  const cookies = h.getSetCookie();
  if (cookies.length) res.setHeader("set-cookie", cookies);
  // The visitor may be gone by now, and pipeline() would then throw without closing the file.
  if (res.destroyed) return void stream?.destroy();
  res.writeHead(out.status);
  if (!stream) return void res.end();
  await (zip ? pipeline(stream, zip, res) : pipeline(stream, res));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = createApp(process.env);
  const port = Number(process.env.PORT || 8080);
  // With DEV_LOGIN anyone who can connect can sign in as anyone, so then only this machine can.
  app.server.listen(port, process.env.DEV_LOGIN === "1" ? "127.0.0.1" : undefined, () => console.log(`Anyview: cổng ${port}, app ${process.env.APP_ORIGIN}, trang xem ${process.env.VIEW_ORIGIN}`));
  for (const s of ["SIGTERM", "SIGINT"]) process.once(s, () => { setTimeout(() => process.exit(0), 8000).unref(); app.close().then(() => process.exit(0)); });
}
