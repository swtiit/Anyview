// The app: the upload page (static assets), the /api/* it calls, and /mcp for AI agents.
// Anyone can sign up with Google; each person sees and changes only their own pages. OWNER_EMAILS see everything.
// Without GOOGLE_CLIENT_SECRET, Google sign-in is off and only the owner gets in, by a link from server/login-link.js.
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET, OWNER_EMAILS (comma separated). Vars: VIEW_ORIGIN.
import {
  ID_RE, MAX_BYTES, QUOTA_BYTES, LIMITS, HISTORY, newId, sha256, b64, b64url, sign, sameText, cookie, pageOf, bodyKey, newBodyKey, securityHeaders, day, attempt,
} from "../../shared/lib.js";
import { speak, t } from "../../shared/lang.js";
import { mcp } from "./mcp.js";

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

export default { fetch: (req, env) => speak(req, () => handle(req, env)) };

async function handle(req, env) {
  const url = new URL(req.url), agent = url.pathname === "/mcp";
  if (!agent && !url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
  // Writes must come from this page: same origin plus a header a plain form or link cannot send. A request with an API
  // key needs neither, because then the cookie is not looked at: see currentUser().
  if (!agent && req.method !== "GET" && !req.headers.has("authorization") && (req.headers.get("origin") !== url.origin || req.headers.get("x-treo") !== "1")) {
    return fail(403, t("Yêu cầu không hợp lệ.", "The request isn't valid."));
  }
  try {
    return agent ? await mcp(req, url, () => currentUser(req, env), agentTools(env)) : await route(req, env, url);
  } catch (e) {
    console.error(e);
    return fail(500, t("Máy chủ gặp lỗi. Thử lại sau ít phút.", "Something went wrong on the server. Try again in a few minutes."));
  }
}

async function route(req, env, url) {
  const path = url.pathname.slice(5); // after "/api/"
  if (path === "auth/google") return googleStart(env, url);
  if (path === "auth/callback") return googleCallback(req, env, url);
  if (path === "auth/dev") return devLogin(env, url);
  if (path === "auth/link") return linkLogin(env, url);
  if (path === "auth/ways") return json({ google: googleOn(env) });
  if (path === "logout" && req.method === "POST") return json({ ok: true }, 200, { "set-cookie": setCookie(SESSION, "", 0) });

  const user = await currentUser(req, env);
  if (!user) return fail(401, t("Bạn chưa đăng nhập, hoặc phiên đăng nhập đã hết.", "You aren't signed in, or your session has ended."));
  if (user.banned_at) return fail(403, `${t("Tài khoản đã bị khoá", "This account is suspended")}${user.ban_reason ? `: ${user.ban_reason}` : ""}.`, { banned: true });

  // A key is for publishing. Whoever finds one must not get at the account, other keys or the admin area.
  if (user.viaKey && !/^(GET pages|POST pages|GET pages\/[^/]+\/html|PUT pages\/[^/]+)$/.test(`${req.method} ${path}`)) {
    return fail(403, t("Khoá API chỉ dùng để xem danh sách, đọc, tải lên và thay trang.", "An API key can only list, read, publish and replace pages."));
  }

  if (path === "me") return me(env, user);
  if (path === "logout-all" && req.method === "POST") {
    await env.DB.prepare("UPDATE users SET session_ver = session_ver + 1 WHERE id = ?").bind(user.id).run();
    return json({ ok: true }, 200, { "set-cookie": setCookie(SESSION, "", 0) });
  }
  if (path === "pages" && req.method === "GET") return json({ pages: await minePages(env, user) });
  if (path === "pages" && req.method === "POST") return upload(env, user, incoming(req, url));
  if (path === "pages/xoa" && req.method === "POST") return deleteMine(req, env, user);
  if (path === "keys" && req.method === "GET") return listKeys(env, user);
  if (path === "keys" && req.method === "POST") return createKey(req, env, user);
  const k = /^keys\/([\w-]{16})$/.exec(path);
  if (k && req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM api_keys WHERE id = ? AND user_id = ?").bind(k[1], user.id).run();
    return json({ ok: true });
  }

  const m = /^pages\/([^/]+)(?:\/(html|versions|versions\/(\d{1,9})(\/html|\/restore)?))?$/.exec(path);
  if (m) {
    const [, id, sub, v, act] = m;
    const row = await pageFor(env, user, id);
    if (!row) return fail(404, t("Không có trang này.", "There is no such page."));
    if (req.method === "GET") {
      if (sub === "html") return pageHtml(req, env, row);
      if (sub === "versions") return listVersions(env, row);
      if (act === "/html") return versionHtml(env, row, Number(v));
      return fail(405, t("Không hỗ trợ thao tác này.", "That isn't supported."));
    }
    if (locked(user, row)) return fail(403, locked403());
    if (req.method === "POST" && act === "/restore") return restore(env, user, row, Number(v));
    if (req.method === "DELETE" && v && !act) return dropVersion(env, row, Number(v));
    if (sub) return fail(405, t("Không hỗ trợ thao tác này.", "That isn't supported."));
    if (req.method === "PATCH") return update(req, env, row, user);
    if (req.method === "PUT") return replace(env, user, row, incoming(req, url));
    if (req.method === "DELETE") {
      await deletePages(env, [row.id]);
      if (row.owner_id !== user.id) await audit(env, user, "xoa-trang", "page", row.id, row.name);
      return json({ ok: true });
    }
    return fail(405, t("Không hỗ trợ thao tác này.", "That isn't supported."));
  }

  if (path.startsWith("admin/")) {
    if (user.role !== "owner") return fail(404, t("Không có trang này.", "There is no such page."));
    return admin(req, env, path.slice(6), user);
  }
  return fail(404, t("Không có trang này.", "There is no such page."));
}

/* ---------- Google sign-in (authorization code + PKCE) ---------- */
const googleOn = (env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET);
async function googleStart(env, url) {
  if (!googleOn(env)) return redirect("/?loi=chua-cai-google");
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
  if (!googleOn(env)) return back("chua-cai-google");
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

/* ---------- Owner's sign-in link, made on the server: see server/login-link.js ---------- */
const LINK_MS = 10 * 60_000;
const ownerEmail = (env) => (env.OWNER_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).find(Boolean);
export async function ownerLink(env, origin) {
  const msg = `${Date.now() + LINK_MS}.${b64url(crypto.getRandomValues(new Uint8Array(16)))}`;
  return `${origin}/api/auth/link?t=${msg}.${await sign(env.SESSION_SECRET, `link.${msg}`)}`;
}
async function linkLogin(env, url) {
  const [exp, nonce, sig, more] = (url.searchParams.get("t") || "").split(".");
  const email = ownerEmail(env);
  if (!email || !sig || more !== undefined || !(await sameText(sig, await sign(env.SESSION_SECRET, `link.${exp}.${nonce}`))) || Number(exp) < Date.now()
    || (await attempt(env.DB, `link:${nonce}`, 1, 2 * LINK_MS)).left < 0) return redirect("/?loi=link-het-han");
  // The account the owner already has, if any: with Google on again, both ways must lead to the same pages.
  const have = await env.DB.prepare("SELECT * FROM users WHERE lower(email) = ? ORDER BY created_at LIMIT 1").bind(email).first();
  const user = await upsertUser(env, have ? { ...have, sub: have.google_sub } : { sub: LINK_SUB + email, email, name: email.split("@")[0], picture: null });
  if (user.banned_at) return redirect("/?loi=bi-khoa");
  return redirect("/", { "set-cookie": setCookie(SESSION, await sessionToken(env, user), SESSION_DAYS * 86400, "Lax") });
}

// Local testing only: needs DEV_LOGIN=1, and only answers on localhost.
async function devLogin(env, url) {
  if (env.DEV_LOGIN !== "1" || url.hostname !== "localhost") return fail(404, t("Không có trang này.", "There is no such page."));
  const email = url.searchParams.get("email") || "nguoi-thu@example.com";
  const user = await upsertUser(env, { sub: `dev-${email}`, email, name: email.split("@")[0], picture: null });
  return redirect("/", { "set-cookie": setCookie(SESSION, await sessionToken(env, user), 86400, "Lax") });
}

const isOwnerEmail = (env, email) =>
  (env.OWNER_EMAILS || "").toLowerCase().split(",").map((s) => s.trim()).filter(Boolean).includes(String(email).toLowerCase());

const LINK_SUB = "link-"; // stands in for the Google id of an account made by a sign-in link, until its owner uses Google
async function upsertUser(env, { sub, email, name, picture }) {
  const now = Date.now();
  const role = isOwnerEmail(env, email) ? "owner" : "user";
  const bySub = (s) => env.DB.prepare("SELECT * FROM users WHERE google_sub = ?").bind(s).first();
  let user = await bySub(sub);
  if (!user && (user = await bySub(LINK_SUB + email.toLowerCase()))) {
    await env.DB.prepare("UPDATE users SET google_sub = ? WHERE id = ?").bind(sub, user.id).run();
  }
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
  const auth = req.headers.get("authorization");
  if (auth !== null) return keyUser(env, auth);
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

/* ---------- API keys, for scripts and AI agents ---------- */
const MAX_KEYS = 10;
const keyHash = async (key) => b64(await sha256(key));
async function keyUser(env, auth) {
  const key = /^Bearer (av_[\w-]{32})$/i.exec(auth)?.[1];
  const row = key && await env.DB.prepare("SELECT u.*, k.id AS key_id, k.last_used_at AS key_used_at FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.hash = ?").bind(await keyHash(key)).first();
  if (!row) return null;
  const now = Date.now(); // to the minute is enough to spot a forgotten key, and saves a write per request
  if (!(row.key_used_at > now - 60_000)) await env.DB.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").bind(now, row.key_id).run();
  return { ...row, role: isOwnerEmail(env, row.email) ? "owner" : "user", viaKey: true };
}
const keyOf = (k) => ({ id: k.id, name: k.name, hint: k.hint, createdAt: k.created_at, lastUsedAt: k.last_used_at ?? null });
async function listKeys(env, user) {
  const { results } = await env.DB.prepare("SELECT * FROM api_keys WHERE user_id = ? ORDER BY created_at DESC").bind(user.id).all();
  return json({ keys: results.map(keyOf), max: MAX_KEYS });
}
async function createKey(req, env, user) {
  const name = clip((await req.json().catch(() => ({}))).name, 60).trim() || t("Không tên", "Untitled");
  const key = `av_${b64url(crypto.getRandomValues(new Uint8Array(24)))}`;
  // Counted and added in one statement, so clicking twice can't pass the limit.
  const row = await env.DB.prepare(`INSERT INTO api_keys (id, user_id, name, hash, hint, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM api_keys WHERE user_id = ?2) < ?7 RETURNING *`)
    .bind(b64url(crypto.getRandomValues(new Uint8Array(12))), user.id, name, await keyHash(key), key.slice(-4), Date.now(), MAX_KEYS).first();
  if (!row) return fail(400, t(`Mỗi tài khoản có tối đa ${MAX_KEYS} khoá. Xoá bớt khoá không dùng rồi thử lại.`, `An account can have up to ${MAX_KEYS} keys. Revoke the ones you don't use and try again.`));
  return json({ key: keyOf(row), secret: key }, 201);
}

/* ---------- own pages ---------- */
// Every way in (the app, an API key, an AI agent) goes through these two. Someone else's page looks exactly like a
// missing one, so ids can't be probed. A key only ever reaches its own person's pages, also when that person is an owner.
async function pageFor(env, user, id) {
  const row = ID_RE.test(id) ? await env.DB.prepare("SELECT * FROM pages WHERE id = ?").bind(id).first() : null;
  return row && (row.owner_id === user.id || (user.role === "owner" && !user.viaKey)) ? row : null;
}
// A taken-down page stays as evidence: its owner can't swap, rename or delete it until the people running Anyview decide.
const locked = (user, row) => !!row.hidden_at && (user.role !== "owner" || !!user.viaKey);
const locked403 = () => t("Trang đã bị gỡ vì vi phạm nên không sửa hay xoá được. Liên hệ người quản lý Anyview nếu bạn cho là nhầm.", "This page was taken down for breaking the terms, so it can't be edited or deleted. Contact whoever runs this Anyview if you think that is a mistake.");
const shown = (env, row) => ({ ...pageOf(row), url: `${env.VIEW_ORIGIN}/${row.id}` });

// A key gets the ordinary limits even when it is an owner's: it may leak.
const limitsFor = (user) => (user.role === "owner" && !user.viaKey ? { bytes: QUOTA_BYTES, pages: null, perDay: null } : LIMITS);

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

async function minePages(env, user) {
  const { results } = await env.DB.prepare("SELECT * FROM pages WHERE owner_id = ? ORDER BY created_at DESC").bind(user.id).all();
  return results.map((r) => shown(env, r));
}

// The browser may keep a copy but must ask each time, so signing out or losing access still counts.
// ?v= names the version the app believes is in use: anything else must not reach it under that number.
async function pageHtml(req, env, row) {
  const want = new URL(req.url).searchParams.get("v");
  if (want && Number(want) !== row.version) return fail(409, t("Trang vừa được thay ở nơi khác.", "This page was just replaced somewhere else."));
  const headers = { "content-type": "text/plain; charset=utf-8", "cache-control": "private, no-cache", etag: `W/"${row.id}-${row.version}-${bodyKey(row).slice(-8)}"`, ...securityHeaders };
  if (req.headers.get("if-none-match") === headers.etag) return new Response(null, { status: 304, headers });
  let obj = await env.PAGES.get(bodyKey(row));
  if (!obj) { // replaced between reading the row and reading the file
    const now = await env.DB.prepare("SELECT * FROM pages WHERE id = ?").bind(row.id).first();
    if (now && bodyKey(now) !== bodyKey(row)) return pageHtml(req, env, now);
    return fail(404, t("Không tìm thấy nội dung trang.", "The page's content couldn't be found."));
  }
  return new Response(obj.body, { headers });
}

const clip = (s, n) => String(s ?? "").slice(0, n);

// What is being sent, with the bytes still unread: they are only let in once there is room for them. The app describes the
// file in x-meta; curl and the like can say ?name=…&file=… or nothing at all.
function incoming(req, url) {
  const length = req.headers.has("content-length") ? Number(req.headers.get("content-length")) : null;
  const meta = { name: url.searchParams.get("name"), file: url.searchParams.get("file") };
  try { Object.assign(meta, JSON.parse(decodeURIComponent(req.headers.get("x-meta") || "{}"))); } catch { return { error: fail(400, t("Thiếu thông tin file.", "Information about the file is missing.")) }; }
  if (length > MAX_BYTES) return { error: fail(413, refused(413)) };
  return { meta, length, body: req.body };
}
const refused = (status) => ({
  400: t("File rỗng.", "The file is empty."), 413: t("File vượt giới hạn 10 MB.", "The file is over the 10 MB limit."), 415: t("File phải là văn bản UTF-8.", "The file must be UTF-8 text."),
  507: t("Máy chủ sắp hết chỗ nên tạm thời không nhận thêm file. Các trang đang có vẫn mở được.", "The server is almost full, so it isn't taking new files for now. Existing pages still open."),
})[status];
const refuse = (status) => Object.assign(new Error(refused(status)), { status });

// Streams the file into the store, so many uploads at once don't pile up in memory. On the way it checks that this is
// UTF-8 (the browser has already converted what it sends) and keeps the beginning, to find a title in.
async function store(env, key, body) {
  if (!body) throw refuse(400);
  const dec = new TextDecoder("utf-8", { fatal: true });
  let head = "";
  const text = (...a) => { try { return dec.decode(...a); } catch { throw refuse(415); } };
  const check = new TransformStream({
    transform(bytes, out) { const t = text(bytes, { stream: true }); if (head.length < 65_536) head += t; out.enqueue(bytes); },
    flush() { text(); },
  });
  const { size } = await env.PAGES.put(key, body.pipeThrough(check), { httpMetadata: { contentType: "text/html; charset=utf-8" } });
  if (!size) throw refuse(400);
  return { size, title: titleOf(head) };
}
function titleOf(html) {
  // Step by step, not one regex: on a file full of "<title" that takes quadratic time, and everybody waits.
  const from = html.search(/<title[\s>]/i), open = from < 0 ? -1 : html.indexOf(">", from), end = open < 0 ? -1 : html.indexOf("<", open);
  const raw = end < 0 || !/^<\/title/i.test(html.slice(end, end + 7)) ? "" : html.slice(open + 1, end);
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return raw.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (all, d, x, n) => {
    const code = d ? Number(d) : x ? parseInt(x, 16) : 0;
    return n ? named[n.toLowerCase()] ?? all : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  }).replace(/\s+/g, " ").trim();
}
const fileCols = (meta, size, user) => {
  const missing = Array.isArray(meta.missing) ? meta.missing.map((x) => clip(x, 200)) : [];
  return [clip(meta.file, 120), size, clip(meta.charset, 30) || "utf-8", clip(meta.charsetNote, 200) || null, JSON.stringify(missing.slice(0, 50)), missing.length, user.viaKey ? 1 : 0];
};

// Room is taken before anything is written. Each step is one conditional UPDATE, and those run one at a time, so parallel
// uploads each see the previous one's reservation instead of all passing the same check. The account pays for the pages
// it shows (`was`: the file that is about to be replaced), the store for every file in it.
// `size` is what was announced, or null for a request that doesn't say. Once the file is in, settle() returns the difference.
async function reserve(env, user, size, { was = 0, pages = 0 } = {}) {
  const lim = limitsFor(user), today = day(), known = size !== null;
  size ??= MAX_BYTES;
  const undo = [];
  const release = async () => { for (const u of undo.splice(0).reverse()) await u(); };
  const reject = async (status, msg) => { await release(); return { error: fail(status, msg) }; };

  const d = await env.DB.prepare(`INSERT INTO upload_days (user_id, day, n) VALUES (?1, ?2, 1)
      ON CONFLICT (user_id, day) DO UPDATE SET n = n + 1 WHERE ?3 IS NULL OR n < ?3 RETURNING n`)
    .bind(user.id, today, lim.perDay).first();
  if (!d) return reject(429, t(`Mỗi ngày tải lên tối đa ${lim.perDay} lần. Thử lại vào ngày mai (sau 7 giờ sáng).`, `You can upload up to ${lim.perDay} times a day. Try again tomorrow after 7 am Vietnam time (midnight UTC).`));
  undo.push(() => env.DB.prepare("UPDATE upload_days SET n = n - 1 WHERE user_id = ? AND day = ?").bind(user.id, today).run());

  await env.DB.prepare("INSERT INTO usage (user_id, bytes, pages) VALUES (?, 0, 0) ON CONFLICT (user_id) DO NOTHING").bind(user.id).run();
  // Restoring an old version can put an account over its limit; a smaller file must still be let in then.
  const u = await env.DB.prepare(`UPDATE usage SET bytes = bytes + ?2, pages = pages + ?3
      WHERE user_id = ?1 AND (?2 <= 0 OR bytes + ?2 <= ?4) AND (?3 = 0 OR ?5 IS NULL OR pages + ?3 <= ?5) RETURNING bytes`)
    .bind(user.id, size - was, pages, lim.bytes, lim.pages).first();
  if (!u) {
    const cur = await usage(env, user);
    return reject(507, lim.pages && pages && cur.pages + pages > lim.pages
      ? t(`Mỗi tài khoản giữ tối đa ${lim.pages} trang. Xoá bớt trang cũ rồi thử lại.`, `An account can keep up to ${lim.pages} pages. Delete some old ones and try again.`)
      : t(`Tài khoản đã dùng hết ${Math.round(lim.bytes / 1024 ** 2)} MB. Xoá bớt trang cũ rồi thử lại.`, `This account has used up its ${Math.round(lim.bytes / 1024 ** 2)} MB. Delete some old pages and try again.`));
  }
  undo.push(() => env.DB.prepare("UPDATE usage SET bytes = bytes - ?, pages = pages - ? WHERE user_id = ?").bind(size - was, pages, user.id).run());

  const take = () => env.DB.prepare("UPDATE totals SET bytes = bytes + ?1 WHERE id = 1 AND bytes + ?1 <= ?2 RETURNING bytes").bind(size, QUOTA_BYTES).first();
  let room = await take();
  // Old versions give way to new pages. Not for a request that didn't say its size: it would push out 10 MB for nothing.
  while (!room && known && await dropVersions(env, `SELECT id FROM (SELECT v.id, SUM(v.size) OVER (ORDER BY v.id) - v.size AS before
      FROM page_versions v JOIN pages p ON p.id = v.page_id WHERE p.hidden_at IS NULL)
      WHERE before < (SELECT bytes FROM totals WHERE id = 1) + ? - ?`, size, QUOTA_BYTES)) room = await take();
  if (!room) return reject(507, t("Kho chung đã đầy. Thử lại sau.", "The shared storage is full. Try again later."));
  undo.push(() => env.DB.prepare("UPDATE totals SET bytes = bytes - ? WHERE id = 1").bind(size).run());

  const settle = async (real) => {
    const extra = size - real;
    size = real; // release() reads this, so what is returned here is not returned twice
    if (extra) await env.DB.batch([
      env.DB.prepare("UPDATE usage SET bytes = bytes - ? WHERE user_id = ?").bind(extra, user.id),
      env.DB.prepare("UPDATE totals SET bytes = bytes - ? WHERE id = 1").bind(extra),
    ]);
  };
  return { settle, release };
}

const changed = () => t("Trang vừa được thay ở nơi khác. Tải lại rồi thử lại.", "This page was just replaced somewhere else. Reload and try again.");
const FILE_COLS = "file, size, charset, charset_note, missing, missing_count, by_key";
// Puts the file in use away as an old version. Used together with an UPDATE under the same conditions, in one batch, so
// either both happen or neither: only if nobody replaced the file or took the page down since `row` was read.
const SAME = "id = ? AND version = ? AND hidden_at IS ?";
const putAway = (env, row, and = "", ...args) => env.DB.prepare(`INSERT INTO page_versions (page_id, version, body_key, ${FILE_COLS}, created_at)
    SELECT id, version, COALESCE(body_key, 'p/' || id), ${FILE_COLS}, COALESCE(updated_at, created_at) FROM pages WHERE ${SAME} ${and}`)
  .bind(row.id, row.version, row.hidden_at, ...args);

// Swap the file behind an existing link. Name, password, expiry and the link itself stay as they are.
async function replace(env, user, row, { error, meta, length, body }) {
  if (error) return error;
  // Someone editing the source says which version they started from, so they can't undo somebody else's change unseen.
  if (meta.version != null && meta.version !== row.version) return fail(409, changed());
  const room = await reserve(env, { ...user, id: row.owner_id }, length, { was: row.size });
  if (room.error) return room.error;
  // New file first, then the rows: whatever fails, the link keeps serving a whole page.
  const key = newBodyKey(row.id);
  const undo = async () => { await room.release(); await env.PAGES.delete(key).catch((e) => console.error(e)); };
  let saved;
  try {
    const { size } = await store(env, key, body);
    await room.settle(size);
    const [, r] = await env.DB.batch([
      putAway(env, row),
      env.DB.prepare(`UPDATE pages SET (${FILE_COLS}) = (?, ?, ?, ?, ?, ?, ?), version = version + 1, updated_at = ?, body_key = ? WHERE ${SAME} RETURNING *`)
        .bind(...fileCols(meta, size, user), Date.now(), key, row.id, row.version, row.hidden_at),
    ]);
    saved = r.results[0];
  } catch (e) {
    await undo();
    if (!e.status || e.status === 507) console.error(e);
    if (e.status) return fail(e.status, refused(e.status));
    return fail(500, t("Lưu file không được, trang vẫn giữ bản cũ. Thử lại sau ít phút.", "The file couldn't be saved; the page still has its old version. Try again in a few minutes."));
  }
  if (!saved) { await undo(); return fail(409, changed()); }
  await trimHistory(env, row.owner_id);
  if (row.owner_id !== user.id) await audit(env, user, "thay-file", "page", row.id, row.name);
  return json({ page: shown(env, saved) });
}

async function upload(env, user, { error, meta, length, body }) {
  if (error) return error;
  const room = await reserve(env, user, length, { pages: 1 });
  if (room.error) return room.error;
  let id, row; // the first body sits at p/<id>, so body_key stays NULL
  do id = newId(); while (await env.DB.prepare("SELECT 1 FROM pages WHERE id = ?").bind(id).first());
  try {
    const { size, title } = await store(env, bodyKey({ id }), body);
    await room.settle(size);
    row = await env.DB.prepare(`INSERT INTO pages (id, owner_id, name, ${FILE_COLS}, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`)
      .bind(id, user.id, clip(meta.name, 120).trim() || clip(title, 120) || t("Không tên", "Untitled"), ...fileCols(meta, size, user), Date.now()).first();
  } catch (e) {
    await room.release();
    await env.PAGES.delete(bodyKey({ id })).catch(() => {});
    if (!e.status || e.status === 507) console.error(e);
    if (e.status) return fail(e.status, refused(e.status));
    return fail(500, t("Lưu file không được. Thử lại sau ít phút.", "The file couldn't be saved. Try again in a few minutes."));
  }
  return json({ page: shown(env, row) }, 201);
}

/* ---------- earlier versions of a page ---------- */
// `which` selects ids. The DELETE itself says what it removed, so two requests dropping the same version count it once,
// and a version that was just restored is not here any more and keeps its file.
async function dropVersions(env, which, ...args) {
  const { results: gone } = await env.DB.prepare(`DELETE FROM page_versions WHERE id IN (${which}) RETURNING size, body_key`).bind(...args).all();
  if (!gone.length) return 0;
  await env.DB.prepare("UPDATE totals SET bytes = bytes - ? WHERE id = 1").bind(gone.reduce((n, g) => n + g.size, 0)).run();
  await env.PAGES.delete(gone.map((g) => g.body_key));
  return gone.length;
}
// The page itself is saved by now, so failing to tidy up must not turn into an error for the person.
const trimHistory = (env, owner) => dropVersions(env, `SELECT id FROM (SELECT v.id,
    ROW_NUMBER() OVER (PARTITION BY v.page_id, v.by_key ORDER BY v.id DESC) AS nth, SUM(v.size) OVER (PARTITION BY v.by_key ORDER BY v.id DESC) AS upto
    FROM page_versions v JOIN pages p ON p.id = v.page_id WHERE p.owner_id = ? AND p.hidden_at IS NULL) WHERE nth > ? OR upto > ?`,
  owner, HISTORY.perPage, HISTORY.bytes).catch((e) => console.error(e));

async function listVersions(env, row) {
  const { results } = await env.DB.prepare("SELECT version, file, size, missing_count, created_at FROM page_versions WHERE page_id = ? ORDER BY id DESC").bind(row.id).all();
  return json({ versions: results.map((v) => ({ version: v.version, file: v.file || "", size: v.size, missingCount: v.missing_count, createdAt: v.created_at })) });
}
const gone = () => t("Bản này không còn được giữ.", "This version is no longer kept.");
async function versionHtml(env, row, v) {
  const old = await env.DB.prepare("SELECT body_key FROM page_versions WHERE page_id = ? AND version = ?").bind(row.id, v).first();
  const obj = old && await env.PAGES.get(old.body_key);
  return obj ? new Response(obj.body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...securityHeaders } }) : fail(404, gone());
}
// Swaps places: the file in use becomes the newest old version, and the chosen one is live again under a new version number.
async function restore(env, user, row, v) {
  const there = "AND EXISTS (SELECT 1 FROM page_versions WHERE page_id = ? AND version = ?)";
  const [, r] = await env.DB.batch([
    putAway(env, row, there, row.id, v),
    env.DB.prepare(`UPDATE pages SET (${FILE_COLS}, body_key) = (SELECT ${FILE_COLS}, body_key FROM page_versions WHERE page_id = ? AND version = ?),
        version = version + 1, updated_at = ? WHERE ${SAME} ${there} RETURNING *`).bind(row.id, v, Date.now(), row.id, row.version, row.hidden_at, row.id, v),
    env.DB.prepare("DELETE FROM page_versions WHERE page_id = ?1 AND version = ?2 AND body_key = (SELECT body_key FROM pages WHERE id = ?1)").bind(row.id, v),
  ]);
  const saved = r.results[0];
  if (!saved) {
    const still = await env.DB.prepare("SELECT 1 FROM page_versions WHERE page_id = ? AND version = ?").bind(row.id, v).first();
    return still ? fail(409, changed()) : fail(404, gone());
  }
  // No limit is checked here: pages and old versions together take as much room as before.
  await env.DB.prepare("UPDATE usage SET bytes = bytes + ? WHERE user_id = ?").bind(saved.size - row.size, row.owner_id).run();
  await trimHistory(env, row.owner_id);
  if (row.owner_id !== user.id) await audit(env, user, "khoi-phuc", "page", row.id, `${row.name} · ${t("bản", "version")} ${v}`);
  return json({ page: shown(env, saved) });
}
async function dropVersion(env, row, v) {
  const n = await dropVersions(env, "SELECT v.id FROM page_versions v JOIN pages p ON p.id = v.page_id WHERE p.id = ? AND p.hidden_at IS ? AND v.version = ?", row.id, row.hidden_at, v);
  return n ? json({ ok: true }) : fail(404, gone());
}

async function update(req, env, row, user) {
  let body;
  try { body = await req.json(); } catch { return fail(400, t("Yêu cầu không hợp lệ.", "The request isn't valid.")); }
  const set = {};
  if ("name" in body) {
    const name = clip(String(body.name).trim(), 120);
    if (!name) return fail(400, t("Tên trang không được để trống.", "The page needs a name."));
    set.name = name;
  }
  if ("expiresAt" in body) {
    const until = body.expiresAt === null ? null : Number(body.expiresAt);
    if (until !== null && !(until > 0)) return fail(400, t("Hạn dùng không hợp lệ.", "The expiry isn't valid."));
    set.expires_at = until;
  }
  if (body.pass) {
    // proof = PBKDF2(password, salt) computed in the browser; only its SHA-256 is kept,
    // so reading the database does not give anyone a value they could submit at the password screen.
    const { salt, proof } = body.pass;
    if (typeof salt !== "string" || typeof proof !== "string" || salt.length > 64 || proof.length > 128) return fail(400, t("Mật khẩu không hợp lệ.", "The password isn't valid."));
    set.pass_salt = salt;
    set.pass_check = b64(await sha256(proof));
  }
  if (body.clearPass) { set.pass_salt = null; set.pass_check = null; }
  // The browser hands back what this API gave it as prevPass; anything else would leave a page nobody can unlock.
  if (body.restorePass) {
    const { salt, check } = body.restorePass;
    if (typeof salt !== "string" || salt.length > 64 || !/^[A-Za-z0-9+/]{43}=$/.test(check)) return fail(400, t("Mật khẩu không hợp lệ.", "The password isn't valid."));
    set.pass_salt = salt;
    set.pass_check = check;
  }
  // Taking a page down or putting it back is the owner's call, not the uploader's.
  if (user.role === "owner" && "hidden" in body) {
    set.hidden_at = body.hidden ? Date.now() : null;
    set.hidden_reason = body.hidden ? clip(body.hidden, 200) : null;
  }
  const cols = Object.keys(set);
  if (!cols.length) return fail(400, t("Không có gì để lưu.", "There is nothing to save."));
  await env.DB.prepare(`UPDATE pages SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`).bind(...cols.map((c) => set[c]), row.id).run();
  if ("hidden_at" in set) await audit(env, user, set.hidden_at ? "go-trang" : "hien-lai", "page", row.id, `${row.name}${set.hidden_reason ? ` · ${set.hidden_reason}` : ""}`);
  const saved = await env.DB.prepare("SELECT * FROM pages WHERE id = ?").bind(row.id).first();
  return json({ page: shown(env, saved), prevPass: row.pass_check ? { salt: row.pass_salt, check: row.pass_check } : null });
}

/* ---------- for AI agents: mcp.js speaks the protocol, these do the work ---------- */
const agentTools = (env) => ({
  allow: async (user) => (await attempt(env.DB, `mcp:${user.id}`, 300, 10 * 60_000)).left >= 0,
  list: async (user) => (await minePages(env, user)).slice(0, 200),
  async read(user, id) {
    const row = await pageFor(env, user, id);
    return row && { page: shown(env, row), html: async () => { const obj = await env.PAGES.get(bodyKey(row)); return obj ? new Response(obj.body).text() : null; } };
  },
  async publish(user, { id, name, html }) {
    const bytes = new TextEncoder().encode(html);
    const file = { meta: { name }, length: bytes.length, body: new Blob([bytes]).stream() };
    if (id === undefined) return upload(env, user, file);
    const row = await pageFor(env, user, id);
    if (!row) return fail(404, t("Không có trang này.", "There is no such page."));
    return locked(user, row) ? fail(403, locked403()) : replace(env, user, row, file);
  },
});

/* ---------- deleting ---------- */
// D1 caps bound parameters per statement, so ids go in chunks.
const chunks = (arr, n = 50) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
async function deletePages(env, ids) {
  for (const part of chunks(ids)) {
    const q = part.map(() => "?").join(",");
    // Counters drop by what these DELETEs actually removed, so two deletes racing on the same page count it once.
    const [{ results: old }, { results: gone }] = await env.DB.batch([
      env.DB.prepare(`DELETE FROM page_versions WHERE page_id IN (${q}) RETURNING size, body_key`).bind(...part),
      env.DB.prepare(`DELETE FROM pages WHERE id IN (${q}) RETURNING id, owner_id, size, body_key`).bind(...part),
    ]);
    if (!gone.length) continue;
    const per = new Map();
    for (const g of gone) { const o = per.get(g.owner_id) || { bytes: 0, n: 0 }; o.bytes += g.size; o.n++; per.set(g.owner_id, o); }
    await env.DB.batch([
      ...[...per].map(([owner, o]) => env.DB.prepare("UPDATE usage SET bytes = bytes - ?, pages = pages - ? WHERE user_id = ?").bind(o.bytes, o.n, owner)),
      env.DB.prepare("UPDATE totals SET bytes = bytes - ? WHERE id = 1").bind([...gone, ...old].reduce((s, g) => s + g.size, 0)),
      env.DB.prepare(`UPDATE reports SET resolved_at = ?, resolution = 'xoa-trang' WHERE resolved_at IS NULL AND page_id IN (${q})`).bind(Date.now(), ...part),
    ]);
    await env.PAGES.delete([...gone.map(bodyKey), ...old.map((v) => v.body_key)]);
  }
}
const cleanIds = (ids) => [...new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string" && ID_RE.test(x)))].slice(0, 500);

async function deleteMine(req, env, user) {
  const { ids } = await req.json().catch(() => ({}));
  const wanted = cleanIds(ids);
  if (!wanted.length) return fail(400, t("Chưa chọn trang nào.", "No page was chosen."));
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
  p.missing_count, p.views, (p.pass_check IS NOT NULL) AS has_pass, u.id AS owner_id, u.email AS owner_email, u.banned_at AS owner_banned,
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
        (SELECT COUNT(*) FROM pages) AS pages, (SELECT bytes FROM totals WHERE id = 1) AS bytes, (SELECT COALESCE(SUM(size), 0) FROM page_versions) AS history,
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
    if (!ids.length) return fail(400, t("Chưa chọn trang nào.", "No page was chosen."));
    if (!["delete", "hide", "unhide"].includes(body.action)) return fail(400, t("Thao tác không hợp lệ.", "That action isn't valid."));
    const rows = [];
    for (const part of chunks(ids)) {
      const { results } = await env.DB.prepare(`SELECT p.id, p.name, u.email AS owner_email FROM pages p JOIN users u ON u.id = p.owner_id WHERE p.id IN (${part.map(() => "?").join(",")})`).bind(...part).all();
      rows.push(...results);
    }
    const reason = clip(body.reason, 200) || t("Vi phạm quy định sử dụng", "Broke the terms of use");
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
      .bind(me.id, me.email, act, r.id, clip(`${r.name} · ${t("của", "owner")} ${r.owner_email}${body.action === "hide" ? ` · ${reason}` : ""}`, 300), Date.now())));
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
    if (!["go-trang", "khoa-tai-khoan", "bo-qua"].includes(body.resolution)) return fail(400, t("Cách xử lý không hợp lệ.", "That resolution isn't valid."));
    const r = await env.DB.prepare("SELECT r.page_id, p.name FROM reports r LEFT JOIN pages p ON p.id = r.page_id WHERE r.id = ?").bind(Number(rm[1])).first();
    if (!r) return fail(404, t("Không có báo cáo này.", "There is no such report."));
    // One decision closes every open report about the same page.
    await env.DB.prepare("UPDATE reports SET resolved_at = ?, resolution = ? WHERE page_id = ? AND resolved_at IS NULL")
      .bind(Date.now(), body.resolution, r.page_id).run();
    if (body.resolution === "bo-qua") await audit(env, me, "xu-ly-bao-cao", "page", r.page_id, `${r.name || r.page_id} · ${t("bỏ qua báo cáo", "reports dismissed")}`);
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
    if (!user) return fail(404, t("Không có tài khoản này.", "There is no such account."));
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
    if (!target) return fail(404, t("Không có tài khoản này.", "There is no such account."));
    if (um[2] === "delete-pages") {
      const { results } = await env.DB.prepare("SELECT id FROM pages WHERE owner_id = ?").bind(target.id).all();
      await deletePages(env, results.map((r) => r.id));
      await audit(env, me, "xoa-het-trang", "user", target.id, `${target.email} · ${results.length} trang`);
      return json({ deleted: results.length });
    }
    if (target.role === "owner") return fail(400, t("Không khoá được tài khoản chủ.", "The owner's account can't be suspended."));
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
  return fail(404, t("Không có trang này.", "There is no such page."));
}
