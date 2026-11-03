// Treo app worker: the upload page (static assets) and the /api/* it calls.
// Anyone can sign up with Google; each person sees and changes only their own pages. OWNER_EMAILS see everything.
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET, OWNER_EMAILS (comma separated). Vars: VIEW_ORIGIN.
import {
  PREFIX, ID_RE, MAX_BYTES, QUOTA_BYTES, LIMITS, newId, sha256, b64, b64url, sign, sameText, cookie, pageOf, securityHeaders, day,
} from "../../shared/lib.js";

// __Host- cookies can only be set by this exact host, without a Domain attribute. Pages on xem.… share our site
// (workers.dev is the public suffix, coloring-worker.workers.dev the registrable domain), so without the prefix
// a page there could plant its own session cookie for the parent domain and log visitors into an attacker's account.
const SESSION = "__Host-treo_s";
const OAUTH = "__Host-treo_oauth";
const SESSION_DAYS = 30;

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...securityHeaders, ...headers } });
const fail = (status, error, extra = {}) => json({ error, ...extra }, status);
function redirect(to, headers = {}) {
  const h = new Headers({ location: to, "cache-control": "no-store" });
  for (const [k, v] of Object.entries(headers)) for (const one of [].concat(v)) h.append(k, one); // one Set-Cookie header per cookie
  return new Response(null, { status: 302, headers: h });
}
const setCookie = (name, value, maxAge, sameSite = "Lax") =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=${sameSite}`;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    // Writes must come from this page: same origin plus a header a plain form or link cannot send.
    if (req.method !== "GET" && (req.headers.get("origin") !== url.origin || req.headers.get("x-treo") !== "1")) {
      return fail(403, "Yêu cầu không hợp lệ.");
    }
    try {
      return await route(req, env, url);
    } catch (e) {
      console.error(e);
      return fail(500, "Máy chủ gặp lỗi. Thử lại sau ít phút.");
    }
  },
};

async function route(req, env, url) {
  const path = url.pathname.slice(5); // after "/api/"
  if (path === "auth/google") return googleStart(env, url);
  if (path === "auth/callback") return googleCallback(req, env, url);
  if (path === "auth/dev") return devLogin(env, url);
  if (path === "logout" && req.method === "POST") return json({ ok: true }, 200, { "set-cookie": setCookie(SESSION, "", 0) });

  const user = await currentUser(req, env);
  if (!user) return fail(401, "Bạn chưa đăng nhập, hoặc phiên đăng nhập đã hết.");
  if (user.banned_at) return fail(403, `Tài khoản đã bị khoá${user.ban_reason ? `: ${user.ban_reason}` : ""}.`, { banned: true });

  if (path === "me") return me(env, user);
  if (path === "logout-all" && req.method === "POST") {
    await env.DB.prepare("UPDATE users SET session_ver = session_ver + 1 WHERE id = ?").bind(user.id).run();
    return json({ ok: true }, 200, { "set-cookie": setCookie(SESSION, "", 0) });
  }
  if (path === "pages" && req.method === "GET") return listMine(env, user);
  if (path === "pages" && req.method === "POST") return upload(req, env, user);
  if (path === "pages/xoa" && req.method === "POST") return deleteMine(req, env, user);

  const m = /^pages\/([^/]+)(\/html)?$/.exec(path);
  if (m) {
    if (!ID_RE.test(m[1])) return fail(404, "Không có trang này.");
    const row = await env.DB.prepare("SELECT * FROM pages WHERE id = ?").bind(m[1]).first();
    // Someone else's page looks exactly like a missing one, so ids can't be probed.
    if (!row || (row.owner_id !== user.id && user.role !== "owner")) return fail(404, "Không có trang này.");
    if (m[2] && req.method === "GET") return pageHtml(env, row);
    // A taken-down page stays as evidence: its owner can't swap, rename or delete it until the owner of Treo decides.
    if (row.hidden_at && user.role !== "owner" && req.method !== "GET") return fail(403, "Trang đã bị gỡ vì vi phạm nên không sửa hay xoá được. Liên hệ người quản lý Treo nếu bạn cho là nhầm.");
    if (req.method === "PATCH") return update(req, env, row, user);
    if (req.method === "PUT" && !m[2]) return replace(req, env, row, user);
    if (req.method === "DELETE") {
      await deletePages(env, [row.id]);
      if (row.owner_id !== user.id) await audit(env, user, "xoa-trang", "page", row.id, row.name);
      return json({ ok: true });
    }
    return fail(405, "Không hỗ trợ thao tác này.");
  }

  if (path.startsWith("admin/")) {
    if (user.role !== "owner") return fail(404, "Không có trang này.");
    return admin(req, env, path.slice(6), user);
  }
  return fail(404, "Không có trang này.");
}

/* ---------- Google sign-in (authorization code + PKCE) ---------- */
async function googleStart(env, url) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSION_SECRET) return redirect("/?loi=chua-cai-google");
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await sha256(verifier));
  const sig = await sign(env.SESSION_SECRET, `oauth.${state}.${verifier}`);
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/api/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  // Lax so the cookie comes back on Google's top-level redirect to the callback.
  return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`, { "set-cookie": setCookie(OAUTH, `${state}.${verifier}.${sig}`, 600) });
}

async function googleCallback(req, env, url) {
  const clear = setCookie(OAUTH, "", 0);
  const back = (code) => redirect(`/?loi=${code}`, { "set-cookie": clear });
  if (url.searchParams.get("error")) return back("huy-dang-nhap");
  const [state, verifier, sig] = (cookie(req, OAUTH) || "").split(".");
  if (!state || state !== url.searchParams.get("state") || !(await sameText(sig || "", await sign(env.SESSION_SECRET, `oauth.${state}.${verifier}`)))) {
    return back("phien-dang-nhap-loi");
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: url.searchParams.get("code") || "",
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${url.origin}/api/auth/callback`,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  if (!res.ok) { console.error("token exchange", res.status, await res.text()); return back("google-tu-choi"); }
  const { id_token } = await res.json();
  // The token came straight from Google over TLS, so its claims can be read without re-checking the signature
  // (Google's OpenID guide allows this); audience, issuer and expiry are still checked.
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(id_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))));
  if (claims.aud !== env.GOOGLE_CLIENT_ID || !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) || claims.exp * 1000 < Date.now()) {
    return back("phien-dang-nhap-loi");
  }
  if (!claims.email_verified) return back("email-chua-xac-minh");
  const user = await upsertUser(env, { sub: claims.sub, email: claims.email, name: claims.name, picture: claims.picture });
  if (user.banned_at) return back("bi-khoa");
  return redirect("/", { "set-cookie": [clear, setCookie(SESSION, await sessionToken(env, user), SESSION_DAYS * 86400, "Lax")] });
}

// Local testing only: `wrangler dev` with DEV_LOGIN=1 in .dev.vars, and only on localhost.
async function devLogin(env, url) {
  if (env.DEV_LOGIN !== "1" || url.hostname !== "localhost") return fail(404, "Không có trang này.");
  const email = url.searchParams.get("email") || "nguoi-thu@example.com";
  const user = await upsertUser(env, { sub: `dev-${email}`, email, name: email.split("@")[0], picture: null });
  return redirect("/", { "set-cookie": setCookie(SESSION, await sessionToken(env, user), 86400, "Lax") });
}

const isOwnerEmail = (env, email) =>
  (env.OWNER_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean).includes(String(email).toLowerCase());

async function upsertUser(env, { sub, email, name, picture }) {
  const now = Date.now();
  const role = isOwnerEmail(env, email) ? "owner" : "user";
  let user = await env.DB.prepare("SELECT * FROM users WHERE google_sub = ?").bind(sub).first();
  if (user) {
    await env.DB.prepare("UPDATE users SET email = ?, name = ?, picture = ?, role = ?, last_login_at = ? WHERE id = ?")
      .bind(email, name || null, picture || null, role, now, user.id).run();
    return { ...user, email, name, picture, role };
  }
  const id = b64url(crypto.getRandomValues(new Uint8Array(12)));
  await env.DB.prepare("INSERT INTO users (id, google_sub, email, name, picture, role, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, sub, email, name || null, picture || null, role, now, now).run();
  return { id, google_sub: sub, email, name, picture, role, banned_at: null, session_ver: 1 };
}

// Token: "<user id>.<session_ver>.<expiry>.<hmac>". Bumping session_ver (or banning) ends every session at once.
async function sessionToken(env, user) {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  const msg = `${user.id}.${user.session_ver ?? 1}.${exp}`;
  return `${msg}.${await sign(env.SESSION_SECRET, `session.${msg}`)}`;
}
async function currentUser(req, env) {
  if (!env.SESSION_SECRET) return null;
  const parts = (cookie(req, SESSION) || "").split(".");
  if (parts.length !== 4) return null;
  const [id, ver, exp, sig] = parts;
  if (Number(exp) < Date.now() || !(await sameText(sig, await sign(env.SESSION_SECRET, `session.${id}.${ver}.${exp}`)))) return null;
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  if (!user || String(user.session_ver) !== ver) return null;
  // Owner rights follow OWNER_EMAILS on every request, so removing an email takes effect at once.
  return { ...user, role: isOwnerEmail(env, user.email) ? "owner" : "user" };
}

/* ---------- own pages ---------- */
const limitsFor = (user) => (user.role === "owner" ? { bytes: QUOTA_BYTES, pages: null, perDay: null } : LIMITS);

async function usage(env, user) {
  const [mine, today] = await env.DB.batch([
    env.DB.prepare("SELECT bytes, pages FROM usage WHERE user_id = ?").bind(user.id),
    env.DB.prepare("SELECT n FROM upload_days WHERE user_id = ? AND day = ?").bind(user.id, day()),
  ]);
  return { pages: mine.results[0]?.pages || 0, bytes: mine.results[0]?.bytes || 0, today: today.results[0]?.n || 0 };
}

async function me(env, user) {
  const u = await usage(env, user);
  const open = user.role === "owner"
    ? (await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE resolved_at IS NULL").first()).n
    : 0;
  return json({
    user: { email: user.email, name: user.name, picture: user.picture, role: user.role },
    viewOrigin: env.VIEW_ORIGIN,
    limits: limitsFor(user),
    usage: u,
    openReports: open,
  });
}

async function listMine(env, user) {
  const { results } = await env.DB.prepare("SELECT * FROM pages WHERE owner_id = ? ORDER BY created_at DESC").bind(user.id).all();
  return json({ pages: results.map(pageOf) });
}

async function pageHtml(env, row) {
  const obj = await env.PAGES.get(PREFIX + row.id);
  if (!obj) return fail(404, "Không tìm thấy nội dung trang.");
  return new Response(obj.body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...securityHeaders } });
}

const clip = (s, n) => String(s ?? "").slice(0, n);

// Body is the page decoded to UTF-8 in the browser; x-meta carries what the browser found in it.
async function readUpload(req) {
  if (Number(req.headers.get("content-length") || 0) > MAX_BYTES) return { error: fail(413, "File vượt giới hạn 10 MB.") };
  let meta;
  try { meta = JSON.parse(decodeURIComponent(req.headers.get("x-meta") || "{}")); } catch { return { error: fail(400, "Thiếu thông tin file.") }; }
  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return { error: fail(413, "File vượt giới hạn 10 MB.") };
  const missing = Array.isArray(meta.missing) ? meta.missing.map((x) => clip(x, 200)) : [];
  return { meta, body, missing };
}

// Quota is reserved before anything is written. Each step is one conditional UPDATE, which D1 runs one at a
// time, so parallel uploads each see the previous one's reservation instead of all passing the same check.
// Returns a release() that undoes the reservation if the upload then fails, or a ready error response.
async function reserve(env, user, bytesDelta, newPages) {
  const lim = limitsFor(user);
  const undo = [];
  const release = async () => { for (const u of undo.reverse()) await u(); };
  const reject = async (status, msg) => { await release(); return { error: fail(status, msg) }; };

  const d = await env.DB.prepare(`INSERT INTO upload_days (user_id, day, n) VALUES (?1, ?2, 1)
      ON CONFLICT (user_id, day) DO UPDATE SET n = n + 1 WHERE ?3 IS NULL OR n < ?3 RETURNING n`)
    .bind(user.id, day(), lim.perDay).first();
  if (!d) return reject(429, `Mỗi ngày tải lên tối đa ${lim.perDay} lần. Thử lại vào ngày mai (sau 7 giờ sáng).`);
  undo.push(() => env.DB.prepare("UPDATE upload_days SET n = n - 1 WHERE user_id = ? AND day = ?").bind(user.id, day()).run());

  const t = await env.DB.prepare("UPDATE totals SET bytes = bytes + ?1 WHERE id = 1 AND bytes + ?1 <= ?2 RETURNING bytes").bind(bytesDelta, QUOTA_BYTES).first();
  if (!t) return reject(507, "Kho chung đã đầy. Thử lại sau.");
  undo.push(() => env.DB.prepare("UPDATE totals SET bytes = bytes - ? WHERE id = 1").bind(bytesDelta).run());

  const u = await env.DB.prepare(`INSERT INTO usage (user_id, bytes, pages) VALUES (?1, 0, 0)
      ON CONFLICT (user_id) DO NOTHING`).bind(user.id).run()
    .then(() => env.DB.prepare(`UPDATE usage SET bytes = bytes + ?2, pages = pages + ?3
      WHERE user_id = ?1 AND bytes + ?2 <= ?4 AND (?5 IS NULL OR pages + ?3 <= ?5) RETURNING bytes, pages`)
      .bind(user.id, bytesDelta, newPages, lim.bytes, lim.pages).first());
  if (!u) {
    const cur = await usage(env, user);
    return reject(507, lim.pages && cur.pages + newPages > lim.pages
      ? `Mỗi tài khoản giữ tối đa ${lim.pages} trang. Xoá bớt trang cũ rồi thử lại.`
      : `Tài khoản đã dùng hết ${Math.round(lim.bytes / 1024 ** 2)} MB. Xoá bớt trang cũ rồi thử lại.`);
  }
  undo.push(() => env.DB.prepare("UPDATE usage SET bytes = bytes - ?, pages = pages - ? WHERE user_id = ?").bind(bytesDelta, newPages, user.id).run());
  return { release };
}

// Swap the file behind an existing link. Name, password, expiry and the link itself stay as they are.
async function replace(req, env, row, user) {
  const { error, meta, body, missing } = await readUpload(req);
  if (error) return error;
  const owner = { ...user, id: row.owner_id };
  const { error: over, release } = await reserve(env, owner, body.byteLength - row.size, 0);
  if (over) return over;
  // Only applies if nobody replaced the file in between; otherwise the size we reserved against is stale.
  const r = await env.DB.prepare(`UPDATE pages SET file = ?, size = ?, charset = ?, charset_note = ?, missing = ?, missing_count = ?,
                    version = version + 1, updated_at = ? WHERE id = ? AND version = ?`)
    .bind(clip(meta.file, 120), body.byteLength, clip(meta.charset, 30) || "utf-8", clip(meta.charsetNote, 200) || null,
      JSON.stringify(missing.slice(0, 50)), missing.length, Date.now(), row.id, row.version).run();
  if (!r.meta.changes) { await release(); return fail(409, "Trang vừa được thay ở nơi khác. Tải lại rồi thử lại."); }
  try { await env.PAGES.put(PREFIX + row.id, body, { httpMetadata: { contentType: "text/html; charset=utf-8" } }); }
  catch (e) { console.error(e); return fail(500, "Lưu file không được. Thử lại sau ít phút."); }
  const saved = await env.DB.prepare("SELECT * FROM pages WHERE id = ?").bind(row.id).first();
  return json({ page: pageOf(saved) });
}

async function upload(req, env, user) {
  const { error, meta, body, missing } = await readUpload(req);
  if (error) return error;
  const { error: over, release } = await reserve(env, user, body.byteLength, 1);
  if (over) return over;

  let id;
  do id = newId(); while (await env.DB.prepare("SELECT 1 FROM pages WHERE id = ?").bind(id).first());
  try {
    await env.PAGES.put(PREFIX + id, body, { httpMetadata: { contentType: "text/html; charset=utf-8" } }); // decoded in the browser; stored as UTF-8
    await env.DB.prepare(`INSERT INTO pages (id, owner_id, name, file, size, charset, charset_note, missing, missing_count, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, user.id, clip(meta.name, 120) || "Không tên", clip(meta.file, 120), body.byteLength, clip(meta.charset, 30) || "utf-8",
        clip(meta.charsetNote, 200) || null, JSON.stringify(missing.slice(0, 50)), missing.length, Date.now()).run();
  } catch (e) {
    console.error(e);
    await release();
    await env.PAGES.delete(PREFIX + id).catch(() => {});
    return fail(500, "Lưu file không được. Thử lại sau ít phút.");
  }
  const row = await env.DB.prepare("SELECT * FROM pages WHERE id = ?").bind(id).first();
  return json({ page: pageOf(row) }, 201);
}

async function update(req, env, row, user) {
  let body;
  try { body = await req.json(); } catch { return fail(400, "Yêu cầu không hợp lệ."); }
  const set = {};
  if ("name" in body) {
    const name = clip(String(body.name).trim(), 120);
    if (!name) return fail(400, "Tên trang không được để trống.");
    set.name = name;
  }
  if ("expiresAt" in body) {
    const t = body.expiresAt === null ? null : Number(body.expiresAt);
    if (t !== null && !(t > 0)) return fail(400, "Hạn dùng không hợp lệ.");
    set.expires_at = t;
  }
  if (body.pass) {
    // proof = PBKDF2(password, salt) computed in the browser; only its SHA-256 is kept,
    // so reading the database does not give anyone a value they could submit at the password screen.
    const { salt, proof } = body.pass;
    if (typeof salt !== "string" || typeof proof !== "string" || salt.length > 64 || proof.length > 128) return fail(400, "Mật khẩu không hợp lệ.");
    set.pass_salt = salt;
    set.pass_check = b64(await sha256(proof));
  }
  if (body.clearPass) { set.pass_salt = null; set.pass_check = null; }
  if (body.restorePass) { set.pass_salt = clip(body.restorePass.salt, 64); set.pass_check = clip(body.restorePass.check, 64); }
  // Taking a page down or putting it back is the owner's call, not the uploader's.
  if (user.role === "owner" && "hidden" in body) {
    set.hidden_at = body.hidden ? Date.now() : null;
    set.hidden_reason = body.hidden ? clip(body.hidden, 200) : null;
  }
  const cols = Object.keys(set);
  if (!cols.length) return fail(400, "Không có gì để lưu.");
  await env.DB.prepare(`UPDATE pages SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`).bind(...cols.map((c) => set[c]), row.id).run();
  if ("hidden_at" in set) await audit(env, user, set.hidden_at ? "go-trang" : "hien-lai", "page", row.id, `${row.name}${set.hidden_reason ? ` · ${set.hidden_reason}` : ""}`);
  const saved = await env.DB.prepare("SELECT * FROM pages WHERE id = ?").bind(row.id).first();
  return json({ page: pageOf(saved), prevPass: row.pass_check ? { salt: row.pass_salt, check: row.pass_check } : null });
}

/* ---------- deleting ---------- */
// D1 caps bound parameters per statement, so ids go in chunks.
const chunks = (arr, n = 50) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
async function deletePages(env, ids) {
  for (const part of chunks(ids)) {
    const q = part.map(() => "?").join(",");
    // Counters drop by what this DELETE actually removed, so two deletes racing on the same page count it once.
    const { results: gone } = await env.DB.prepare(`DELETE FROM pages WHERE id IN (${q}) RETURNING id, owner_id, size`).bind(...part).all();
    if (!gone.length) continue;
    const per = new Map();
    for (const g of gone) { const o = per.get(g.owner_id) || { bytes: 0, n: 0 }; o.bytes += g.size; o.n++; per.set(g.owner_id, o); }
    await env.DB.batch([
      ...[...per].map(([owner, o]) => env.DB.prepare("UPDATE usage SET bytes = bytes - ?, pages = pages - ? WHERE user_id = ?").bind(o.bytes, o.n, owner)),
      env.DB.prepare("UPDATE totals SET bytes = bytes - ? WHERE id = 1").bind(gone.reduce((s, g) => s + g.size, 0)),
      env.DB.prepare(`UPDATE reports SET resolved_at = ?, resolution = 'xoa-trang' WHERE resolved_at IS NULL AND page_id IN (${q})`).bind(Date.now(), ...part),
    ]);
    await env.PAGES.delete(gone.map((g) => PREFIX + g.id));
  }
}
const cleanIds = (ids) => [...new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string" && ID_RE.test(x)))].slice(0, 500);

async function deleteMine(req, env, user) {
  const { ids } = await req.json().catch(() => ({}));
  const wanted = cleanIds(ids);
  if (!wanted.length) return fail(400, "Chưa chọn trang nào.");
  const own = [];
  for (const part of chunks(wanted)) {
    const { results } = await env.DB.prepare(`SELECT id FROM pages WHERE owner_id = ? AND hidden_at IS NULL AND id IN (${part.map(() => "?").join(",")})`).bind(user.id, ...part).all();
    own.push(...results.map((r) => r.id));
  }
  await deletePages(env, own);
  return json({ deleted: own });
}

async function audit(env, me, action, type, id, detail) {
  await env.DB.prepare("INSERT INTO audit (actor_id, actor_email, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(me.id, me.email, action, type, String(id), detail ? clip(detail, 300) : null, Date.now()).run();
}

/* ---------- owner: overview, every page, accounts, reports, audit log ---------- */
const ADMIN_PAGE_COLS = `p.id, p.name, p.file, p.size, p.created_at, p.updated_at, p.version, p.expires_at, p.hidden_at, p.hidden_reason,
  p.missing_count, (p.pass_check IS NOT NULL) AS has_pass, u.id AS owner_id, u.email AS owner_email, u.banned_at AS owner_banned,
  (SELECT COUNT(*) FROM reports r WHERE r.page_id = p.id AND r.resolved_at IS NULL) AS open_reports`;
const DAY_MS = 86400_000;

async function admin(req, env, path, me) {
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};

  if (path === "stats" && req.method === "GET") {
    const since = Date.now() - 30 * DAY_MS;
    const vnDay = "date((created_at + 25200000) / 1000, 'unixepoch')"; // days in Vietnam time (UTC+7)
    const [tot, signups, pages, uploads, recentUsers, recentReports] = await env.DB.batch([
      env.DB.prepare(`SELECT
        (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM users WHERE banned_at IS NOT NULL) AS banned,
        (SELECT COUNT(*) FROM pages) AS pages, (SELECT COALESCE(SUM(size), 0) FROM pages) AS bytes,
        (SELECT COUNT(*) FROM pages WHERE hidden_at IS NOT NULL) AS hidden,
        (SELECT COUNT(*) FROM reports WHERE resolved_at IS NULL) AS open_reports,
        (SELECT COUNT(DISTINCT page_id) FROM reports WHERE resolved_at IS NULL) AS reported_pages,
        (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS users_30d, (SELECT COUNT(*) FROM pages WHERE created_at > ?1) AS pages_30d`).bind(since),
      env.DB.prepare(`SELECT ${vnDay} AS day, COUNT(*) AS n FROM users WHERE created_at > ? GROUP BY day`).bind(since),
      env.DB.prepare(`SELECT ${vnDay} AS day, COUNT(*) AS n FROM pages WHERE created_at > ? GROUP BY day`).bind(since),
      env.DB.prepare("SELECT day, SUM(n) AS n FROM upload_days WHERE day >= ? GROUP BY day").bind(day(since)),
      env.DB.prepare(`SELECT u.id, u.email, u.name, u.created_at, COUNT(p.id) AS pages FROM users u LEFT JOIN pages p ON p.owner_id = u.id
                      GROUP BY u.id ORDER BY u.created_at DESC LIMIT 5`),
      env.DB.prepare(`SELECT r.page_id, p.name AS page_name, u.email AS owner_email, COUNT(*) AS n, MAX(r.created_at) AS last_at
                      FROM reports r LEFT JOIN pages p ON p.id = r.page_id LEFT JOIN users u ON u.id = p.owner_id
                      WHERE r.resolved_at IS NULL GROUP BY r.page_id ORDER BY last_at DESC LIMIT 5`),
    ]);
    return json({
      totals: tot.results[0], quota: QUOTA_BYTES,
      series: { signups: signups.results, pages: pages.results, uploads: uploads.results },
      recentUsers: recentUsers.results, recentReports: recentReports.results,
    });
  }

  if (path === "pages" && req.method === "GET") {
    const { results } = await env.DB.prepare(`SELECT ${ADMIN_PAGE_COLS} FROM pages p JOIN users u ON u.id = p.owner_id ORDER BY p.created_at DESC LIMIT 5000`).all();
    return json({ pages: results });
  }
  if (path === "pages/bulk" && req.method === "POST") {
    const ids = cleanIds(body.ids);
    if (!ids.length) return fail(400, "Chưa chọn trang nào.");
    if (!["delete", "hide", "unhide"].includes(body.action)) return fail(400, "Thao tác không hợp lệ.");
    const rows = [];
    for (const part of chunks(ids)) {
      const { results } = await env.DB.prepare(`SELECT p.id, p.name, u.email AS owner_email FROM pages p JOIN users u ON u.id = p.owner_id WHERE p.id IN (${part.map(() => "?").join(",")})`).bind(...part).all();
      rows.push(...results);
    }
    const reason = clip(body.reason, 200) || "Vi phạm quy định sử dụng";
    if (body.action === "delete") await deletePages(env, rows.map((r) => r.id));
    for (const part of chunks(rows.map((r) => r.id))) {
      const q = part.map(() => "?").join(",");
      if (body.action === "hide") {
        await env.DB.batch([
          env.DB.prepare(`UPDATE pages SET hidden_at = ?, hidden_reason = ? WHERE id IN (${q})`).bind(Date.now(), reason, ...part),
          env.DB.prepare(`UPDATE reports SET resolved_at = ?, resolution = 'go-trang' WHERE resolved_at IS NULL AND page_id IN (${q})`).bind(Date.now(), ...part),
        ]);
      }
      if (body.action === "unhide") await env.DB.prepare(`UPDATE pages SET hidden_at = NULL, hidden_reason = NULL WHERE id IN (${q})`).bind(...part).run();
    }
    const act = { delete: "xoa-trang", hide: "go-trang", unhide: "hien-lai" }[body.action];
    await env.DB.batch(rows.map((r) => env.DB.prepare("INSERT INTO audit (actor_id, actor_email, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, 'page', ?, ?, ?)")
      .bind(me.id, me.email, act, r.id, clip(`${r.name} · của ${r.owner_email}${body.action === "hide" ? ` · ${reason}` : ""}`, 300), Date.now())));
    return json({ done: rows.map((r) => r.id) });
  }

  if (path === "reports" && req.method === "GET") {
    const { results } = await env.DB.prepare(`
      SELECT r.id, r.page_id, r.reason, r.note, r.created_at,
             p.name AS page_name, p.hidden_at, u.id AS user_id, u.email AS user_email, u.banned_at,
             (SELECT COUNT(*) FROM reports r2 WHERE r2.page_id = r.page_id AND r2.resolved_at IS NULL) AS page_reports
      FROM reports r LEFT JOIN pages p ON p.id = r.page_id LEFT JOIN users u ON u.id = p.owner_id
      WHERE r.resolved_at IS NULL ORDER BY r.created_at DESC LIMIT 500`).all();
    return json({ reports: results });
  }
  const rm = /^reports\/(\d+)\/resolve$/.exec(path);
  if (rm && req.method === "POST") {
    if (!["go-trang", "khoa-tai-khoan", "bo-qua"].includes(body.resolution)) return fail(400, "Cách xử lý không hợp lệ.");
    const r = await env.DB.prepare("SELECT r.page_id, p.name FROM reports r LEFT JOIN pages p ON p.id = r.page_id WHERE r.id = ?").bind(Number(rm[1])).first();
    if (!r) return fail(404, "Không có báo cáo này.");
    // One decision closes every open report about the same page.
    await env.DB.prepare("UPDATE reports SET resolved_at = ?, resolution = ? WHERE page_id = ? AND resolved_at IS NULL")
      .bind(Date.now(), body.resolution, r.page_id).run();
    if (body.resolution === "bo-qua") await audit(env, me, "xu-ly-bao-cao", "page", r.page_id, `${r.name || r.page_id} · bỏ qua báo cáo`);
    return json({ ok: true });
  }

  if (path === "users" && req.method === "GET") {
    const { results } = await env.DB.prepare(`
      SELECT u.id, u.email, u.name, u.picture, u.role, u.banned_at, u.ban_reason, u.created_at, u.last_login_at,
             COUNT(p.id) AS pages, COALESCE(SUM(p.size), 0) AS bytes,
             (SELECT COUNT(*) FROM reports r JOIN pages p2 ON p2.id = r.page_id WHERE p2.owner_id = u.id AND r.resolved_at IS NULL) AS open_reports
      FROM users u LEFT JOIN pages p ON p.owner_id = u.id GROUP BY u.id ORDER BY u.created_at DESC LIMIT 5000`).all();
    return json({ users: results });
  }
  const ud = /^users\/([^/]+)$/.exec(path);
  if (ud && req.method === "GET") {
    const user = await env.DB.prepare(`SELECT id, email, name, picture, role, banned_at, ban_reason, created_at, last_login_at FROM users WHERE id = ?`).bind(ud[1]).first();
    if (!user) return fail(404, "Không có tài khoản này.");
    const [pages, reports, log] = await env.DB.batch([
      env.DB.prepare(`SELECT ${ADMIN_PAGE_COLS} FROM pages p JOIN users u ON u.id = p.owner_id WHERE p.owner_id = ? ORDER BY p.created_at DESC`).bind(user.id),
      env.DB.prepare(`SELECT r.id, r.page_id, r.reason, r.note, r.created_at, r.resolved_at, r.resolution, p.name AS page_name
                      FROM reports r JOIN pages p ON p.id = r.page_id WHERE p.owner_id = ? ORDER BY r.created_at DESC LIMIT 100`).bind(user.id),
      env.DB.prepare(`SELECT * FROM audit WHERE (target_type = 'user' AND target_id = ?1)
                      OR (target_type = 'page' AND target_id IN (SELECT id FROM pages WHERE owner_id = ?1)) ORDER BY created_at DESC LIMIT 100`).bind(user.id),
    ]);
    const today = await env.DB.prepare("SELECT n FROM upload_days WHERE user_id = ? AND day = ?").bind(user.id, day()).first();
    return json({ user, pages: pages.results, reports: reports.results, audit: log.results, today: today?.n || 0, limits: limitsFor({ role: isOwnerEmail(env, user.email) ? "owner" : "user" }) });
  }
  const um = /^users\/([^/]+)\/(ban|unban|delete-pages)$/.exec(path);
  if (um && req.method === "POST") {
    const target = await env.DB.prepare("SELECT id, email, role FROM users WHERE id = ?").bind(um[1]).first();
    if (!target) return fail(404, "Không có tài khoản này.");
    if (um[2] === "delete-pages") {
      const { results } = await env.DB.prepare("SELECT id FROM pages WHERE owner_id = ?").bind(target.id).all();
      await deletePages(env, results.map((r) => r.id));
      await audit(env, me, "xoa-het-trang", "user", target.id, `${target.email} · ${results.length} trang`);
      return json({ deleted: results.length });
    }
    if (target.role === "owner") return fail(400, "Không khoá được tài khoản chủ.");
    const reason = clip(body.reason, 200) || null;
    if (um[2] === "ban") {
      await env.DB.prepare("UPDATE users SET banned_at = ?, ban_reason = ?, session_ver = session_ver + 1 WHERE id = ?").bind(Date.now(), reason, target.id).run();
      await audit(env, me, "khoa", "user", target.id, `${target.email}${reason ? ` · ${reason}` : ""}`);
    } else {
      await env.DB.prepare("UPDATE users SET banned_at = NULL, ban_reason = NULL WHERE id = ?").bind(target.id).run();
      await audit(env, me, "mo-khoa", "user", target.id, target.email);
    }
    return json({ ok: true });
  }

  if (path === "audit" && req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM audit ORDER BY created_at DESC LIMIT 1000").all();
    return json({ audit: results });
  }
  return fail(404, "Không có trang này.");
}
