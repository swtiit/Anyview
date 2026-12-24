// Anyview viewer worker: what someone who received a link sees at /<id>.
// Secret: VIEW_SECRET (random; signs the cookie that remembers a correct page password for 12 hours, keys IP hashes).
// Var: APP_ORIGIN (the upload app, where "/" sends people).
import { ID_RE, bodyKey, PBKDF2_ITER, sha256, safeEqual, makeToken, checkToken, cookie, attempt, clearAttempts, isExpired, securityHeaders, ipHash } from "../../shared/lib.js";
import { PRELUDE_VERSION, prelude, preludeOffset } from "../../shared/prelude.js";

const PASS_TTL_MS = 12 * 3600_000;
const REASONS = {
  "lua-dao": "Lừa đảo, giả mạo (trang đăng nhập, ngân hàng, cơ quan…)",
  "ma-doc": "Chứa mã độc hoặc tự tải file về máy",
  "vi-pham": "Nội dung vi phạm pháp luật, xúc phạm, bạo lực",
  "khac": "Lý do khác",
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/_treo/")) return env.ASSETS.fetch(req);
    if (url.pathname === "/favicon.ico") return Response.redirect(`${url.origin}/_treo/icon.svg`, 302);
    if (url.pathname === "/" && env.APP_ORIGIN) return Response.redirect(env.APP_ORIGIN, 302);
    const m = /^\/([^/]+)(\/mat-khau|\/bao-cao)?\/?$/.exec(url.pathname);
    if (!m || !ID_RE.test(m[1])) return notFound(url);
    const id = m[1];
    try {
      if (m[2] === "/mat-khau") return req.method === "POST" ? await checkPassword(req, env, url, id) : Response.redirect(`${url.origin}/${id}`, 303);
      if (m[2] === "/bao-cao") return req.method === "POST" ? await submitReport(req, env, url, id) : reportForm(url, id);
      return await view(req, env, ctx, url, id);
    } catch (e) {
      console.error(e);
      return screen(500, "Chưa mở được trang", `<div class="ic err">${ICON.alert}</div>
        <h1>Chưa mở được trang</h1>
        <p>Có lỗi khi tải trang, không phải do link sai. Thử lại sau ít phút.</p>
        <button class="btn" onclick="location.reload()">Thử lại</button>`);
    }
  },
};

// Sent by a page of this host itself, not by another site (or an uploaded page) through its visitors' browsers.
function fromHere(req, url) {
  const site = req.headers.get("sec-fetch-site"), origin = req.headers.get("origin");
  return (!site || site === "same-origin") && (!origin || origin === url.origin);
}

const pageRow = (env, id) => env.DB.prepare(
  "SELECT p.*, u.banned_at AS owner_banned, u.role AS owner_role FROM pages p JOIN users u ON u.id = p.owner_id WHERE p.id = ?",
).bind(id).first();

// Every uploaded page runs in a sandbox with an opaque origin. Without it all pages on this host would share one origin
// (and one site with whatever else lives on the parent domain): a page could read another page with the visitor's
// unlock cookie, plant cookies for the parent domain, or act on neighbouring apps. The prelude makes up for what the
// sandbox takes away (localStorage, cookies). Popups leave the sandbox so ordinary links open normal sites.
const SANDBOX = "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-pointer-lock allow-presentation";
// Chat apps fetch a link to build its preview card; that is not someone opening it.
const PREVIEW_BOT = /bot\b|crawler|spider|facebookexternalhit|facebookcatalog|zalo.*(preview|share)|whatsapp\/|slack|telegram|skype|discord|embedly|curl\/|wget\//i;

async function view(req, env, ctx, url, id, again = false) {
  const row = await pageRow(env, id);
  if (!row) return notFound(url);
  if (row.hidden_at || row.owner_banned) return takenDown();
  if (isExpired(row)) return expired(row);
  const dest = req.headers.get("sec-fetch-dest");
  const locked = !!row.pass_check;
  if (locked) {
    const ok = env.VIEW_SECRET && (await checkToken(env.VIEW_SECRET, `${id}.${row.pass_salt}`, cookie(req, `t_${id}`)));
    if (!ok) return gate(id, row.pass_salt);
    // Unlocked content is only sent as a top-level page load, so no other page can fetch or frame it.
    if (dest && dest !== "document") return new Response("Trang có mật khẩu chỉ mở trực tiếp trong trình duyệt.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", ...securityHeaders } });
  }
  // Pages from accounts other than the owner's carry a small "report" link, so a recipient of a scam page has somewhere to go.
  const reportHref = row.owner_role === "owner" ? null : `${url.origin}/${id}/bao-cao`;
  const headers = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": locked ? "private, no-store" : "no-cache",
    "content-security-policy": locked ? `${SANDBOX}; frame-ancestors 'none'` : SANDBOX,
    ...securityHeaders,
  };
  // A page with a password has no ETag and never answers 304, so a copy cached while it was public is not revived.
  if (!locked) headers.etag = `W/"${row.version}-${bodyKey(row).slice(-8)}-${PRELUDE_VERSION}${reportHref ? "r" : ""}"`;
  const fresh = !locked && req.headers.get("if-none-match") === headers.etag;
  const obj = fresh ? null : await env.PAGES.get(bodyKey(row));
  // The file was replaced between reading the row and reading the file: read both again, once.
  if (!fresh && !obj) return again ? notFound(url) : view(req, env, ctx, url, id, true);

  if (req.method === "GET" && (!dest || dest === "document" || dest === "iframe") && !PREVIEW_BOT.test((req.headers.get("user-agent") || "").slice(0, 512))) {
    // Never touches version or updated_at: a file replacement in progress depends on them. Counting must not fail a view.
    // Our own server collects views and writes them together (server/index.js); on Workers each one is a write.
    if (env.countView) env.countView(id);
    else ctx.waitUntil(env.DB.prepare("UPDATE pages SET views = views + 1, last_view_at = ? WHERE id = ?").bind(Date.now(), id).run().catch((e) => console.error("count", e)));
  }
  return fresh ? new Response(null, { status: 304, headers }) : new Response(insertPrelude(obj.body, prelude(reportHref)), { headers });
}

// Streams the page through, adding the script after its doctype. Only the first 16 KB are held to find that spot.
const HEAD_BYTES = 16384;
function insertPrelude(body, script) {
  let head = new Uint8Array(0), done = false;
  const place = (ctl) => {
    done = true;
    const text = new TextDecoder("latin1").decode(head); // one character per byte, so the offset is a byte offset
    const at = preludeOffset(text);
    ctl.enqueue(head.subarray(0, at));
    ctl.enqueue(new TextEncoder().encode(script));
    ctl.enqueue(head.subarray(at));
  };
  return body.pipeThrough(new TransformStream({
    transform(chunk, ctl) {
      if (done) return ctl.enqueue(chunk);
      const next = new Uint8Array(head.length + chunk.length);
      next.set(head); next.set(chunk, head.length);
      head = next;
      if (head.length >= HEAD_BYTES) place(ctl);
    },
    flush(ctl) { if (!done) place(ctl); },
  }));
}

async function checkPassword(req, env, url, id) {
  const reply = (status, data, headers = {}) =>
    new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
  // A plain form on another site can't send JSON, so nobody else's page can guess with, or use up, a visitor's tries.
  if (!fromHere(req, url) || !/^application\/json\b/i.test(req.headers.get("content-type") || "")) return reply(403, { error: "Yêu cầu không hợp lệ. Mở lại link rồi thử lại." });
  if (!env.VIEW_SECRET) return reply(503, { error: "Trang chưa cài xong phần mật khẩu. Báo người gửi link." });
  const row = await pageRow(env, id);
  if (!row || !row.pass_check || row.hidden_at || row.owner_banned) return reply(404, { error: "Trang không còn ở đây." });
  if (isExpired(row)) return reply(410, { error: "Link đã hết hạn." });

  // Every try counts, before the password is checked: 5 per visitor per 5 minutes and 20 per day, 200 per page per hour from
  // everyone. The daily limit is what keeps one visitor from using up the page's 200 and locking everybody else out.
  const who = await ipHash(req, env.VIEW_SECRET), ipKey = `gate:${id}:${who}`, dayKey = `gate-day:${id}:${who}`;
  const mine = await attempt(env.DB, ipKey, 5, 5 * 60_000);
  if (mine.left < 0) return reply(429, { error: `Thử quá 5 lần. Đợi ${Math.ceil(mine.retryMs / 60_000)} phút rồi thử lại.` });
  const today = await attempt(env.DB, dayKey, 20, 86400_000);
  if (today.left < 0) return reply(429, { error: "Bạn đã thử sai quá nhiều lần hôm nay. Hỏi lại mật khẩu người gửi link rồi thử vào ngày mai." });
  const all = await attempt(env.DB, `gate:${id}`, 200, 3600_000);
  if (all.left < 0) return reply(429, { error: "Trang này đang bị thử mật khẩu quá nhiều. Thử lại sau ít phút, hoặc hỏi người gửi link." });
  let proof;
  try { proof = String((await req.json()).proof || ""); } catch { return reply(400, { error: "Yêu cầu không hợp lệ." }); }
  const want = Uint8Array.from(atob(row.pass_check), (c) => c.charCodeAt(0));
  if (!proof || proof.length > 128 || !safeEqual(await sha256(proof), want)) {
    return reply(401, {
      error: mine.left > 0 ? `Sai mật khẩu. Kiểm tra chữ hoa, chữ thường và bộ gõ tiếng Việt (còn ${mine.left} lần).` : "Sai mật khẩu. Hết lượt thử, đợi 5 phút rồi thử lại.",
    });
  }
  await clearAttempts(env.DB, ipKey);
  await clearAttempts(env.DB, dayKey);
  const token = await makeToken(env.VIEW_SECRET, `${id}.${row.pass_salt}`, PASS_TTL_MS);
  return reply(200, { ok: true }, { "set-cookie": `t_${id}=${token}; Path=/${id}; Max-Age=${PASS_TTL_MS / 1000}; HttpOnly; Secure; SameSite=Lax` });
}

/* ---------- reports ---------- */
function reportForm(url, id, error = "", values = {}) {
  const opts = Object.entries(REASONS).map(([k, label]) =>
    `<label class="check"><input type="radio" name="reason" value="${k}" ${values.reason === k ? "checked" : ""} required>${esc(label)}</label>`).join("");
  return screen(error ? 400 : 200, "Báo trang vi phạm", `
    <h1>Báo trang vi phạm</h1>
    <p class="lead">Trang <span class="addr">${esc(url.host)}/${esc(id)}</span>. Người quản lý Anyview sẽ xem và gỡ trang nếu đúng là vi phạm. Không cần để lại tên hay email.</p>
    <form class="solo-form" method="post" action="/${esc(id)}/bao-cao">
      <fieldset class="field" style="border:0;padding:0;margin:0">
        <legend style="font-size:13px;font-weight:500;color:var(--ink-2);margin-bottom:8px">Trang này có vấn đề gì?</legend>
        <div style="display:grid;gap:10px">${opts}</div>
      </fieldset>
      <div class="field">
        <label for="note">Mô tả thêm (không bắt buộc)</label>
        <textarea class="input" id="note" name="note" maxlength="500" rows="3" style="height:auto;padding:8px 12px;resize:vertical">${esc(values.note || "")}</textarea>
      </div>
      ${error ? `<p class="err-msg" role="alert">${ICON.alert}<span>${esc(error)}</span></p>` : ""}
      <button class="btn primary lg">Gửi báo cáo</button>
    </form>
    <p class="solo-foot"><a href="/${esc(id)}">Quay lại trang</a></p>`);
}

async function submitReport(req, env, url, id) {
  if (!fromHere(req, url)) {
    return new Response("Yêu cầu không hợp lệ.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const form = await req.formData().catch(() => null);
  const reason = String(form?.get("reason") || "");
  const note = String(form?.get("note") || "").slice(0, 500);
  if (!REASONS[reason]) return reportForm(url, id, "Chọn một lý do rồi gửi lại.", { reason, note });
  const page = await env.DB.prepare("SELECT 1 FROM pages WHERE id = ?").bind(id).first();
  if (!page) return notFound(url);
  const ip = await ipHash(req, env.VIEW_SECRET || "local");
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE ip_hash = ? AND created_at > ?").bind(ip, Date.now() - 3600_000).first();
  if (recent.n >= 10) return reportForm(url, id, "Bạn đã gửi nhiều báo cáo trong một giờ. Thử lại sau.", { reason, note });
  // One open report per page per reporter (unique index): sending again from the same connection is a no-op.
  await env.DB.prepare("INSERT OR IGNORE INTO reports (page_id, reason, note, ip_hash, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, reason, note || null, ip, Date.now()).run();
  return screen(200, "Đã gửi báo cáo", `<div class="ic">${ICON.check}</div>
    <h1>Cảm ơn bạn đã báo</h1>
    <p>Người quản lý Anyview sẽ xem trang này. Nếu đúng là vi phạm, trang sẽ bị gỡ và link ngừng hoạt động.</p>
    <p>Nếu trang đã hỏi mật khẩu, số thẻ hay mã OTP của bạn, hãy đổi mật khẩu đó và báo ngân hàng ngay.</p>`);
}

/* ---------- screens ---------- */
// Icons: Lucide 1.66.0 (ISC licence, https://lucide.dev).
const svg = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  search: svg('<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>'),
  clock: svg('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
  lock: svg('<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  alert: svg('<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  ban: svg('<circle cx="12" cy="12" r="10"/><path d="M4.929 4.929 19.07 19.071"/>'),
};

function screen(status, title, inner, extraHead = "") {
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} – Anyview</title><link rel="icon" href="/_treo/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/_treo/theme.css"><link rel="stylesheet" href="/_treo/screens.css">${extraHead}</head>
<body><main class="solo"><div class="solo-box"><div class="brand"><span class="brand-mark" aria-hidden="true"></span>Anyview</div>${inner}</div></main></body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": "frame-ancestors 'none'", ...securityHeaders },
  });
}

function notFound(url) {
  return screen(404, "Không tìm thấy trang", `<div class="ic">${ICON.search}</div>
    <p class="code">Lỗi 404</p>
    <h1>Trang này không còn ở đây</h1>
    <p>Link <span class="addr">${esc(url.host + url.pathname)}</span> không trỏ tới trang nào. Thường là vì:</p>
    <ul><li>người gửi đã xoá trang, hoặc</li><li>link bị thiếu hay sai một ký tự khi sao chép.</li></ul>
    <p>Hãy nhắn người đã gửi link cho bạn để xin link mới.</p>`);
}

function takenDown() {
  return screen(451, "Trang đã bị gỡ", `<div class="ic err">${ICON.ban}</div>
    <h1>Trang này đã bị gỡ</h1>
    <p>Trang vi phạm quy định sử dụng của Anyview nên đã bị gỡ xuống.</p>
    <p>Nếu trang từng hỏi mật khẩu, số thẻ hay mã OTP của bạn, hãy đổi mật khẩu đó và báo ngân hàng ngay.</p>`);
}

function expired(row) {
  const when = new Date(row.expires_at).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
  return screen(410, "Link đã hết hạn", `<div class="ic">${ICON.clock}</div>
    <h1>Link này đã hết hạn</h1>
    <p>Người gửi đặt cho link này chỉ xem được đến ${esc(when)} (giờ Việt Nam).</p>
    <p>Nếu bạn vẫn cần xem, hãy nhắn người gửi để họ gia hạn hoặc gửi link mới.</p>`);
}

// The page name stays hidden until the password is right: the link alone shouldn't tell anyone what's behind it.
function gate(id, salt) {
  return screen(200, "Cần mật khẩu", `<div class="ic">${ICON.lock}</div>
    <h1>Trang này cần mật khẩu</h1>
    <p class="lead">Người gửi đã đặt mật khẩu. Nhập mật khẩu họ gửi cho bạn để xem.</p>
    <form class="solo-form" id="gf" novalidate data-id="${esc(id)}" data-salt="${esc(salt)}" data-iter="${PBKDF2_ITER}">
      <div class="field">
        <label for="gpw">Mật khẩu</label>
        <div class="pw">
          <input class="input" id="gpw" type="password" autocomplete="off" required autofocus aria-describedby="gErr gCaps">
          <button type="button" class="btn ghost toggle" aria-pressed="false" aria-label="Hiện mật khẩu">Hiện</button>
        </div>
        <p class="hint" id="gCaps" hidden>Caps Lock đang bật.</p>
      </div>
      <p class="err-msg" id="gErr" role="alert" hidden></p>
      <button class="btn primary lg" id="gBtn">Xem trang</button>
    </form>
    <p class="solo-foot">Không có mật khẩu? Hỏi người đã gửi link cho bạn. · <a href="/${esc(id)}/bao-cao">Báo vi phạm</a></p>`,
    `<script src="/_treo/gate.js" defer></script>`);
}
