// Static files, read into memory and compressed once at start. Understands the parts of Cloudflare's _headers file we use.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { speak, t } from "../shared/lang.js";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
};

function headerRules(dir) {
  const file = path.join(dir, "_headers");
  const rules = [];
  if (existsSync(file)) for (const line of readFileSync(file, "utf8").split("\n")) {
    if (/^\//.test(line)) rules.push({ prefix: line.trim().replace(/\*$/, ""), exact: !line.trim().endsWith("*"), headers: [] });
    else if (line.trim()) { const i = line.indexOf(":"); rules.at(-1).headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]); }
  }
  return (p) => rules.filter((r) => (r.exact ? p === r.prefix : p.startsWith(r.prefix))).flatMap((r) => r.headers);
}

export function assets(dir, { spa = false } = {}) {
  const rules = headerRules(dir);
  const files = new Map();
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || e.name === "_headers") continue;
    const full = path.join(e.parentPath, e.name);
    const raw = readFileSync(full), type = TYPES[path.extname(e.name)] || "application/octet-stream";
    const text = /^text|json|svg/.test(type) && raw.length > 512;
    files.set("/" + path.relative(dir, full).split(path.sep).join("/"), {
      type, raw, etag: `"${createHash("sha256").update(raw).digest("base64url").slice(0, 20)}"`,
      br: text ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }) : null,
      gzip: text ? gzipSync(raw, { level: 9 }) : null,
    });
  }
  return {
    async fetch(req) {
      if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
      let p = new URL(req.url).pathname;
      let f = files.get(p) || files.get(`${p}.html`);
      // A missing script or font must be a 404, not the app's HTML with a 200. So must /.well-known/…, where AI agents look
      // for a sign-in server we don't have.
      if (!f && spa && !path.extname(p) && !p.startsWith("/.")) f = files.get((p = "/index.html"));
      if (p === "/") f = files.get("/index.html");
      if (!f) return new Response(speak(req, () => t("Không tìm thấy.", "Not found.")), { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
      const h = new Headers({ "content-type": f.type, "cache-control": "no-cache", vary: "accept-encoding" });
      for (const [k, v] of rules(p)) h.set(k, v);
      const accept = req.headers.get("accept-encoding") || "";
      const enc = f.br && /\bbr\b/.test(accept) ? "br" : f.gzip && /\bgzip\b/.test(accept) ? "gzip" : null;
      h.set("etag", enc ? `W/${f.etag}` : f.etag);
      if ((req.headers.get("if-none-match") || "").includes(f.etag)) return new Response(null, { status: 304, headers: h });
      if (enc) h.set("content-encoding", enc);
      const body = enc ? f[enc] : f.raw;
      h.set("content-length", String(body.length));
      return new Response(body, { headers: h });
    },
  };
}
