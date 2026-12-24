// Shared by both workers. Everything here is cheap on CPU: the free plan allows 10 ms per request,
// so the slow password hashing (PBKDF2) runs in the browser and the worker only compares SHA-256 digests.

export const PREFIX = "p/";
export const ID_RE = /^(?:[a-hjkmnp-z2-9]{8}|[a-hjkmnp-z2-9]{10})$/; // newId() below: no 0/o, 1/l/i. Links made before 12/2026 have 8
export const MAX_BYTES = 10 * 1024 * 1024;
export const QUOTA_BYTES = 9 * 1024 ** 3; // refuse uploads past this, before R2 starts billing
export const PBKDF2_ITER = 100_000;
// What one account may use. The owner role is only bound by QUOTA_BYTES.
export const LIMITS = { bytes: 100 * 1024 * 1024, pages: 200, perDay: 30 };
// Replaced files that are kept, on top of LIMITS: per page, and per account. They also go first when the store is full.
export const HISTORY = { perPage: 5, bytes: 100 * 1024 * 1024 };

const enc = new TextEncoder();
export const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
export const b64url = (buf) => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function sha256(data) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data));
}
export function safeEqual(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0; // reads every byte whatever happens; crypto.subtle.timingSafeEqual exists only on Workers
  for (let i = 0; i < a.byteLength; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
// Compare two strings without leaking where they differ.
export async function sameText(a, b) {
  return safeEqual(await sha256(a), await sha256(b));
}

async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", typeof secret === "string" ? enc.encode(secret) : secret,
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
export async function sign(secret, msg) {
  return b64url(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(msg)));
}
// Token format: "<expiry ms>.<hmac>". The message binds whatever must invalidate the token when it changes.
export async function makeToken(secret, msg, ttlMs) {
  const exp = Date.now() + ttlMs;
  return `${exp}.${await sign(secret, `${msg}.${exp}`)}`;
}
export async function checkToken(secret, msg, token) {
  const [exp, sig] = (token || "").split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return sameText(sig, await sign(secret, `${msg}.${exp}`));
}

// A cookie sent more than once means someone planted a second copy (another page on the same site can set one
// for the parent domain), so that counts as no cookie at all rather than guessing which one is real.
export function cookie(req, name) {
  const found = (req.headers.get("cookie") || "").split(/;\s*/).filter((c) => c.startsWith(`${name}=`));
  if (found.length !== 1) return null;
  try { return decodeURIComponent(found[0].slice(name.length + 1)); } catch { return null; }
}

export function newId() {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => a[x % a.length]).join("");
}

// Counts every attempt, wrong or not, in D1. The increment and the read are one statement, so parallel
// requests each get their own number and can't all slip under the limit. Returns how many are left (< 0 = blocked).
export async function attempt(db, key, max, windowMs) {
  const now = Date.now();
  const row = await db.prepare(`INSERT INTO attempts (key, n, window_start) VALUES (?1, 1, ?2)
    ON CONFLICT (key) DO UPDATE SET
      n = CASE WHEN window_start < ?3 THEN 1 ELSE n + 1 END,
      window_start = CASE WHEN window_start < ?3 THEN ?2 ELSE window_start END
    RETURNING n, window_start`).bind(key, now, now - windowMs).first();
  return { left: max - row.n, retryMs: Math.max(0, row.window_start + windowMs - now) };
}
export const clearAttempts = (db, key) => db.prepare("DELETE FROM attempts WHERE key = ?").bind(key).run();

// Every body has its own key and is never overwritten: replacing a file writes a new one, then points the row at it.
export const bodyKey = (row) => row.body_key || PREFIX + row.id;
export const newBodyKey = (id) => `${PREFIX}${id}-${newId()}`;

// D1 row -> what the admin page sees.
export function pageOf(r) {
  let missing = [];
  try { missing = JSON.parse(r.missing || "[]"); } catch { /* keep empty */ }
  return {
    id: r.id,
    name: r.name,
    file: r.file || "",
    size: r.size,
    charset: r.charset || "utf-8",
    charsetNote: r.charset_note || null,
    missing,
    missingCount: r.missing_count || 0,
    hasPass: !!r.pass_check,
    expiresAt: r.expires_at ?? null,
    hidden: r.hidden_at ? { at: r.hidden_at, reason: r.hidden_reason || "" } : null,
    createdAt: r.created_at,
    updatedAt: r.updated_at ?? null,
    version: r.version ?? 1,
    views: r.views ?? 0,
    lastViewAt: r.last_view_at ?? null,
  };
}
export const isExpired = (r) => r.expires_at != null && r.expires_at <= Date.now();

export const securityHeaders = {
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};

export const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
// Who limits are counted against. An IPv6 customer gets a whole /64 to pick addresses from, so that is one visitor.
export function visitor(req) {
  const ip = (req.headers.get("cf-connecting-ip") || "local").toLowerCase();
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.split("::"), parts = (s) => (s ? s.split(":") : []);
  const all = tail === undefined ? parts(head) : [...parts(head), ...Array(Math.max(0, 8 - parts(head).length - parts(tail).length)).fill("0"), ...parts(tail)];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":");
}
// Keyed with a secret: a plain SHA-256 of an IPv4 address can be reversed by trying all 2^32 of them.
export async function ipHash(req, secret) {
  return (await sign(secret, `ip|${visitor(req)}`)).slice(0, 22);
}
