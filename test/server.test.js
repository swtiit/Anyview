// End to end over real HTTP: the same handlers, SQLite and files the server runs with.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { brotliDecompressSync } from "node:zlib";
import { ownerLink } from "../admin/src/index.js";
import { createApp } from "../server/index.js";
import { HISTORY, LIMITS, QUOTA_BYTES } from "../shared/lib.js";

const APP = "http://localhost:4000", VIEW = "http://127.0.0.1:4001";
const dir = mkdtempSync(path.join(os.tmpdir(), "anyview-test-"));
const env = { APP_ORIGIN: APP, VIEW_ORIGIN: VIEW, DATA_DIR: dir, SESSION_SECRET: "s".repeat(32), VIEW_SECRET: "v".repeat(32), OWNER_EMAILS: "chu@example.com", DEV_LOGIN: "1", MIN_FREE_GB: "0.1" };
let app, port;
const start = async () => { app = createApp(env); await new Promise((r) => app.server.listen(0, "127.0.0.1", r)); port = app.server.address().port; };
before(start);
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });

// `chunks` sends the body without saying how long it is, as `curl -T -` does.
function call(origin, method, p, { headers = {}, body, chunks } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: p, agent: false, headers: { host: new URL(origin).host, ...headers } }, (res) => {
      const parts = [];
      res.on("data", (c) => parts.push(c));
      res.on("end", () => { const raw = Buffer.concat(parts); resolve({ status: res.statusCode, headers: res.headers, raw, text: raw.toString(), json: () => JSON.parse(raw.toString()) }); });
    });
    req.on("error", reject);
    if (chunks) { req.flushHeaders(); for (const c of chunks) req.write(c); }
    req.end(body);
  });
}
async function login(email) {
  const r = await call(APP, "GET", `/api/auth/dev?email=${email}`);
  const cookie = r.headers["set-cookie"][0].split(";")[0];
  const send = (method, p, body, extra = {}) => call(APP, method, p, { headers: { cookie, origin: APP, "x-treo": "1", ...extra }, body: body && typeof body === "object" && !Buffer.isBuffer(body) ? JSON.stringify(body) : body });
  return {
    send, cookie,
    versions: async (id) => (await send("GET", `/api/pages/${id}/versions`)).json().versions,
    usage: async () => (await send("GET", "/api/me")).json().usage,
    upload: (html, meta = {}) => send("POST", "/api/pages", html, { "x-meta": encodeURIComponent(JSON.stringify({ name: "Trang", file: "a.html", missing: [], ...meta })) }),
    replace: (id, html, meta = {}) => send("PUT", `/api/pages/${id}`, html, { "x-meta": encodeURIComponent(JSON.stringify({ file: "b.html", ...meta })) }),
    page: async (id) => (await send("GET", "/api/pages")).json().pages.find((x) => x.id === id),
  };
}
const view = (id, headers) => call(VIEW, "GET", `/${id}`, { headers });
const files = () => readdirSync(path.join(dir, "pages/p"));
const sql = (q, ...a) => app.DB.raw.prepare(q).all(...a);
// What has to hold whenever nothing is running: every file belongs to exactly one row, and the counters add up.
function consistent() {
  const keys = sql("SELECT COALESCE(body_key, 'p/' || id) k FROM pages UNION ALL SELECT body_key FROM page_versions").map((r) => r.k.slice(2));
  assert.equal(new Set(keys).size, keys.length, "một file thuộc hai bản");
  assert.deepEqual(files().sort(), [...keys].sort(), "file trên đĩa lệch với cơ sở dữ liệu");
  assert.deepEqual(sql("SELECT u.user_id FROM usage u WHERE u.bytes != (SELECT COALESCE(SUM(size), 0) FROM pages WHERE owner_id = u.user_id) OR u.pages != (SELECT COUNT(*) FROM pages WHERE owner_id = u.user_id)"), [], "dung lượng tài khoản lệch");
  assert.equal(sql("SELECT bytes n FROM totals")[0].n, sql("SELECT (SELECT COALESCE(SUM(size), 0) FROM pages) + (SELECT COALESCE(SUM(size), 0) FROM page_versions) n")[0].n, "tổng kho lệch");
}
const HTML = "<!-- x -->\n<!doctype html><html lang=vi><title>Chào</title><body>Tiếng Việt</body></html>";

test("tải lên rồi mở link: trang chạy cách ly, script chèn sau doctype", async () => {
  const an = await login("an@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  const r = await view(id);
  assert.equal(r.status, 200);
  assert.match(r.headers["content-security-policy"], /^sandbox allow-scripts/);
  assert.doesNotMatch(r.headers["content-security-policy"], /allow-same-origin/);
  assert.match(r.headers["cache-control"], /no-transform/);
  assert.ok(r.text.startsWith("<!-- x -->\n<!doctype html><script>"));
  assert.ok(r.text.endsWith("</script><html lang=vi><title>Chào</title><body>Tiếng Việt</body></html>"));
  assert.ok(r.text.includes(`"${VIEW}/${id}/bao-cao"`));
  const own = await (await login("chu@example.com")).upload(HTML);
  assert.ok(!(await view(own.json().page.id)).text.includes("bao-cao"), "trang của chủ app không có nút báo");
});

test("nén khi trình duyệt nhận br", async () => {
  const an = await login("an@example.com");
  const { id } = (await an.upload(HTML + "x".repeat(200_000))).json().page;
  const r = await view(id, { "accept-encoding": "gzip, br" });
  assert.equal(r.headers["content-encoding"], "br");
  assert.ok(r.raw.length < 5000);
  assert.ok(brotliDecompressSync(r.raw).toString().includes("Tiếng Việt"));
});

test("ETag: 304 khi chưa đổi, bản mới khi thay file, không bao giờ 304 khi có mật khẩu hay bị gỡ", async () => {
  const an = await login("an@example.com"), chu = await login("chu@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  const tag = (await view(id)).headers.etag;
  const same = await view(id, { "if-none-match": tag });
  assert.equal(same.status, 304);
  assert.match(same.headers["content-security-policy"], /^sandbox/);
  assert.equal((await an.replace(id, "<!doctype html>moi")).status, 200);
  const now = await view(id, { "if-none-match": tag });
  assert.equal(now.status, 200);
  assert.ok(now.text.endsWith("moi"));
  await an.send("PATCH", `/api/pages/${id}`, { pass: { salt: "c2FsdA==", proof: "bi-mat" } });
  const gate = await view(id, { "if-none-match": now.headers.etag });
  assert.equal(gate.status, 200);
  assert.ok(gate.text.includes("Trang này cần mật khẩu") && !gate.text.includes("moi"));
  await an.send("PATCH", `/api/pages/${id}`, { clearPass: true });
  await chu.send("PATCH", `/api/pages/${id}`, { hidden: "thử" });
  assert.equal((await view(id, { "if-none-match": now.headers.etag })).status, 451);
});

test("mật khẩu: sai bị chặn, đúng thì mở, quá 5 lần thì khoá, trang khác không lấy được", async () => {
  const an = await login("an@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  await an.send("PATCH", `/api/pages/${id}`, { pass: { salt: "c2FsdA==", proof: "dung" } });
  const tryPw = (proof, ip = "1.1.1.1", headers = {}) => call(VIEW, "POST", `/${id}/mat-khau`, { headers: { "cf-connecting-ip": ip, "content-type": "application/json", origin: VIEW, ...headers }, body: JSON.stringify({ proof }) });
  assert.equal((await tryPw("sai")).status, 401);
  const ok = await tryPw("dung");
  assert.equal(ok.status, 200);
  const cookie = ok.headers["set-cookie"][0].split(";")[0];
  const open = await view(id, { cookie, "sec-fetch-dest": "document" });
  assert.ok(open.text.includes("Tiếng Việt"));
  assert.equal(open.headers.etag, undefined);
  assert.match(open.headers["cache-control"], /no-store/);
  assert.equal((await view(id, { cookie, "sec-fetch-dest": "empty" })).status, 403);
  const codes = await Promise.all(Array.from({ length: 8 }, () => tryPw("sai", "2.2.2.2").then((r) => r.status)));
  assert.equal(codes.filter((c) => c === 401).length, 5);
  assert.equal(codes.filter((c) => c === 429).length, 3);
  // Another website can't use its visitors' browsers to guess, or to lock the page for everyone.
  assert.equal((await tryPw("sai", "3.3.3.3", { "content-type": "text/plain" })).status, 403);
  assert.equal((await tryPw("sai", "3.3.3.3", { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await tryPw("sai", "3.3.3.3", { origin: "https://la.example" })).status, 403);
  assert.equal((await tryPw("dung", "3.3.3.3")).status, 200, "người khác vẫn mở được sau khi một người bị khoá");
  // One IPv6 customer has more addresses than anyone could count, and still gets five tries.
  const v6 = await Promise.all(Array.from({ length: 7 }, (_, i) => tryPw("sai", `2001:db8:1:2::${i + 1}`).then((r) => r.status)));
  assert.equal(v6.filter((c) => c === 401).length, 5);
  assert.equal((await an.send("PATCH", `/api/pages/${id}`, { restorePass: { salt: "x", check: "hỏng" } })).status, 400);
});

test("đếm lượt mở, bỏ qua bot xem trước và tải ngầm, không đụng tới version", async () => {
  const an = await login("an@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  await view(id, { "sec-fetch-dest": "document" });
  await view(id);
  await view(id, { "user-agent": "facebookexternalhit/1.1" });
  await view(id, { "sec-fetch-dest": "empty" });
  await call(VIEW, "HEAD", `/${id}`);
  app.flushViews();
  const p = await an.page(id);
  assert.equal(p.views, 2);
  assert.ok(p.lastViewAt > 0);
  assert.equal(p.version, 1);
  assert.equal(p.updatedAt, null);
});

test("thay file: hai lần thay cùng lúc chỉ một lần thắng, không để lại file thừa, hạn mức đúng", async () => {
  const be = await login("be@example.com");
  const { id } = (await be.upload(HTML)).json().page;
  const n = files().length;
  const rs = await Promise.all([be.replace(id, "<p>mot"), be.replace(id, "<p>haihai")]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  assert.equal(files().length, n + 1, "chỉ thêm bản cũ được giữ lại");
  const p = await be.page(id), use = await be.usage();
  assert.equal(use.bytes, p.size, "bản cũ không tính vào hạn mức");
  assert.equal((await be.send("GET", `/api/pages/${id}/html`)).raw.length, p.size);
  assert.equal(use.today, 2, "lần thay thua không tính vào lượt trong ngày");
  assert.equal((await be.replace(id, "<p>cu", { version: 1 })).status, 409, "đang sửa từ bản đã bị thay");
  consistent();
});

test("lưu file hỏng giữa chừng: link vẫn trả bản cũ, hạn mức không đổi", async () => {
  const cu = await login("cu@example.com");
  const { id, size } = (await cu.upload(HTML)).json().page;
  const put = app.PAGES.put;
  app.PAGES.put = async () => { throw new Error("ổ đĩa đầy (thử)"); };
  const log = console.error; console.error = () => {};
  try { assert.equal((await cu.replace(id, "<p>moi")).status, 500); } finally { app.PAGES.put = put; console.error = log; }
  assert.ok((await view(id)).text.includes("Tiếng Việt"));
  const me = (await cu.send("GET", "/api/me")).json();
  assert.deepEqual(me.usage, { pages: 1, bytes: size, today: 1 });
  assert.equal((await cu.page(id)).version, 1);
  consistent();
});

test("tải lên đồng thời không vượt 30 lần mỗi ngày", async () => {
  const du = await login("du@example.com");
  const codes = await Promise.all(Array.from({ length: 34 }, () => du.upload("<p>x").then((r) => r.status)));
  assert.equal(codes.filter((c) => c === 201).length, 30);
  assert.equal(codes.filter((c) => c === 429).length, 4);
});

test("người khác không thấy, không sửa, không xoá được trang của mình", async () => {
  const an = await login("an@example.com"), la = await login("la@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  assert.equal((await la.send("GET", `/api/pages/${id}/html`)).status, 404);
  assert.equal((await la.replace(id, "x")).status, 404);
  assert.equal((await la.send("DELETE", `/api/pages/${id}`)).status, 404);
  assert.deepEqual((await la.send("POST", "/api/pages/xoa", { ids: [id] })).json().deleted, []);
  assert.equal((await la.send("GET", "/api/admin/stats")).status, 404);
  assert.equal((await view(id)).status, 200);
});

test("xoá trang: link 404, file biến mất", async () => {
  const an = await login("an@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  await an.replace(id, "<p>2");
  await an.send("POST", "/api/pages/xoa", { ids: [id] });
  assert.equal((await view(id)).status, 404);
  assert.ok(!files().some((f) => f.startsWith(id)));
});

test("cổng vào: host lạ, thiếu Origin, body quá lớn, file tĩnh thiếu", async () => {
  assert.equal((await call("http://la.example", "GET", "/")).status, 404);
  assert.equal((await call("http://la.example", "GET", "/up")).status, 200);
  assert.equal((await call(APP, "POST", "/api/pages", { headers: { "x-treo": "1", origin: VIEW }, body: "x" })).status, 403);
  assert.equal((await call(APP, "GET", "/api/me")).status, 401);
  const an = await login("an@example.com");
  assert.equal((await an.upload(Buffer.alloc(10 * 1024 * 1024 + 1, 97))).status, 413);
  // Not signed in: refused without reading the body, and the answer still arrives.
  assert.equal((await call(APP, "POST", "/api/pages", { headers: { "x-treo": "1", origin: APP }, body: Buffer.alloc(9_000_000, 97) })).status, 401);
  assert.equal((await an.send("PATCH", "/api/pages/abcdefgh", "x".repeat(70_000))).status, 413);
  assert.equal((await an.send("POST", "/api/pages/xoa", "x".repeat(70_000))).status, 413, "chỉ tải file lên mới được gửi nhiều");
  assert.equal((await call(APP, "GET", "/assets/khong-co.js")).status, 404);
  assert.equal((await call(APP, "GET", "/.well-known/oauth-protected-resource")).status, 404);
  assert.equal((await call(APP, "GET", "/api/me", { headers: { cookie: "__Host-treo_s=%E0%A4%A" } })).status, 401, "cookie hỏng");
  const html = await call(APP, "GET", "/trang/abcdefgh");
  assert.equal(html.status, 200);
  assert.equal(html.headers["x-frame-options"], "DENY");
  assert.equal((await call(VIEW, "GET", "/")).headers.location, `${APP}/`);
  assert.equal((await call(VIEW, "GET", "/_treo/../../server/index.js")).status, 404);
});

test("đăng nhập Google: chuyển hướng về đúng địa chỉ công khai, huỷ thì xoá cookie", async () => {
  const none = await call(APP, "GET", "/api/auth/google");
  assert.equal(none.headers.location, "/?loi=chua-cai-google");
  assert.deepEqual((await call(APP, "GET", "/api/auth/ways")).json(), { google: false });
  const off = await call(APP, "GET", "/api/auth/callback?error=access_denied");
  assert.equal(off.headers.location, "/?loi=chua-cai-google");
  await app.close();
  Object.assign(env, { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "bi-mat" });
  await start();
  try {
    assert.deepEqual((await call(APP, "GET", "/api/auth/ways")).json(), { google: true });
    const go = new URL((await call(APP, "GET", "/api/auth/google")).headers.location);
    assert.equal(go.searchParams.get("redirect_uri"), `${APP}/api/auth/callback`);
    const back = await call(APP, "GET", "/api/auth/callback?error=access_denied");
    assert.equal(back.headers.location, "/?loi=huy-dang-nhap");
    assert.equal(back.headers["set-cookie"].length, 1);
  } finally {
    await app.close();
    delete env.GOOGLE_CLIENT_ID; delete env.GOOGLE_CLIENT_SECRET;
    await start();
  }
});

test("link đăng nhập của chủ app: dùng một lần, hết hạn hay bị sửa thì thôi, vẫn là tài khoản cũ", async () => {
  const open = (link) => call(APP, "GET", link.slice(APP.length));
  const bad = async (link) => { const r = await open(link); assert.equal(r.headers.location, "/?loi=link-het-han"); assert.equal(r.headers["set-cookie"], undefined); };
  const me = async (r) => (await call(APP, "GET", "/api/me", { headers: { cookie: r.headers["set-cookie"][0].split(";")[0] } })).json().user;
  const link = await ownerLink(env, APP);
  const [exp, ...rest] = link.split("t=")[1].split(".");
  await bad(`${APP}/api/auth/link`);
  await bad(`${APP}/api/auth/link?t=${Number(exp) + 60_000}.${rest.join(".")}`);
  await bad(await ownerLink({ ...env, SESSION_SECRET: "khac" }, APP));
  const now = Date.now;
  Date.now = () => now() - 11 * 60_000;
  const old = await ownerLink(env, APP);
  Date.now = now;
  await bad(old);
  const first = await open(link);
  assert.equal(first.headers.location, "/");
  assert.equal((await me(first)).role, "owner");
  await bad(link);
  const chu = await login("chu@example.com");
  const { id } = (await chu.upload(HTML)).json().page;
  const again = await open(await ownerLink(env, APP));
  const list = (await call(APP, "GET", "/api/pages", { headers: { cookie: again.headers["set-cookie"][0].split(";")[0] } })).json().pages;
  assert.ok(list.some((p) => p.id === id), "link phải vào đúng tài khoản đang có");
  await chu.send("DELETE", `/api/pages/${id}`);

  // An account first made by a link stays the same one when its owner later comes by another way.
  env.OWNER_EMAILS = "moi@example.com,chu@example.com";
  await app.close(); await start();
  try {
    await open(await ownerLink(env, APP));
    await login("moi@example.com");
    assert.equal(sql("SELECT COUNT(*) n FROM users WHERE email = 'moi@example.com'")[0].n, 1);
  } finally {
    env.OWNER_EMAILS = "chu@example.com";
    await app.close(); await start();
  }
});

test("báo vi phạm: gửi hai lần chỉ tính một, chủ app gỡ được trang", async () => {
  const an = await login("an@example.com"), chu = await login("chu@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  const send = () => call(VIEW, "POST", `/${id}/bao-cao`, { headers: { "content-type": "application/x-www-form-urlencoded", origin: VIEW }, body: "reason=lua-dao&note=abc" });
  assert.equal((await send()).status, 200);
  await send();
  const { reports } = (await chu.send("GET", "/api/admin/reports")).json();
  assert.equal(reports.filter((r) => r.page_id === id).length, 1);
  assert.equal((await chu.send("GET", "/api/admin/stats")).status, 200);
  await chu.send("POST", "/api/admin/pages/bulk", { ids: [id], action: "hide", reason: "thử" });
  assert.equal((await view(id)).status, 451);
  assert.equal((await an.send("DELETE", `/api/pages/${id}`)).status, 403);
});

test("khởi động lại: dữ liệu còn nguyên, số đếm lệch được tính lại", async () => {
  const an = await login("an@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  const before = (await an.send("GET", "/api/me")).json().usage;
  app.DB.raw.exec("UPDATE usage SET bytes = 5, pages = 99; UPDATE totals SET bytes = 1");
  await app.close();
  await start();
  assert.equal((await view(id)).status, 200);
  assert.deepEqual((await an.send("GET", "/api/me")).json().usage, before);
  consistent();
});

test("khởi động lại: file không thuộc trang nào được dọn, nhiều bất thường thì để nguyên", async () => {
  const put = (name) => writeFileSync(path.join(dir, "pages/p", name), "thừa");
  const log = console.error; console.error = () => {};
  try {
    put("khongcochu");
    await app.close(); await start();
    await new Promise((r) => setTimeout(r, 50));
    consistent();
    const many = Array.from({ length: 200 }, (_, i) => `la${i}`);
    many.forEach(put);
    await app.close(); await start();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(files().filter((f) => f.startsWith("la")).length, 200);
    many.forEach((f) => rmSync(path.join(dir, "pages/p", f)));
  } finally { console.error = log; }
  consistent();
});

test("tải lên không báo trước độ dài, quá lớn, rỗng hay không phải UTF-8", async () => {
  const ha = await login("ha@example.com");
  const h = { cookie: ha.cookie, origin: APP, "x-treo": "1", "transfer-encoding": "chunked" };
  const send = (chunks) => call(APP, "POST", "/api/pages", { headers: h, chunks });
  const ok = await send(["<title>Báo cáo &amp; số liệu &#273;ẹp</title>", "<p>phần hai"]);
  assert.equal(ok.status, 201);
  assert.equal(ok.json().page.name, "Báo cáo & số liệu đẹp");
  assert.equal(ok.json().page.url, `${VIEW}/${ok.json().page.id}`);
  assert.equal((await ha.usage()).bytes, ok.json().page.size);
  const mb = Buffer.alloc(1024 * 1024, 97);
  assert.equal((await send(Array(11).fill(mb))).status, 413);
  assert.equal((await send([])).status, 400);
  assert.equal((await ha.upload("")).status, 400);
  assert.equal((await ha.upload(Buffer.from([0x3c, 0x70, 0x3e, 0xff, 0xfe, 0x41]))).status, 415);
  // Cut in the middle of a letter, across two chunks: fine. Cut at the very end: not.
  const a = Buffer.from("<p>ắ");
  assert.equal((await send([a.subarray(0, 4), a.subarray(4)])).status, 201);
  assert.equal((await ha.upload(a.subarray(0, 5))).status, 415);
  assert.equal((await ha.usage()).today, 2, "lần tải hỏng không tính lượt");
  consistent();
});

test("đĩa sắp đầy: từ chối và nói rõ, không để lại gì", async () => {
  const ve = await login("ve@example.com"), { minFree } = app.PAGES, log = console.error;
  const { id } = (await ve.upload("<p>co san")).json().page;
  app.PAGES.minFree = Infinity; console.error = () => {};
  try {
    const r = await ve.upload("<p>moi");
    assert.equal(r.status, 507);
    assert.match(r.json().error, /sắp hết chỗ/);
    assert.equal((await ve.replace(id, "<p>moi")).status, 507);
  } finally { app.PAGES.minFree = minFree; console.error = log; }
  assert.ok((await view(id)).text.endsWith("co san"));
  assert.equal((await ve.usage()).pages, 1);
  consistent();
});

test("người gửi hay người xem bỏ đi giữa chừng: không rò file, không để lại gì, không đầy log", async () => {
  const xa = await login("xa@example.com"), { id } = (await xa.upload("<p>" + "x".repeat(300_000))).json().page;
  const open = () => readdirSync("/dev/fd").length, before = open(), errors = [], log = console.error, get = app.PAGES.get.bind(app.PAGES);
  console.error = (e) => errors.push(e);
  const leave = (method, origin, p, headers, act) => new Promise((done) => {
    const req = http.request({ host: "127.0.0.1", port, method, path: p, agent: false, headers: { host: new URL(origin).host, ...headers } }, (res) => { res.on("error", () => {}); act.answer?.(req, res); });
    req.on("error", () => {}).on("close", done);
    act.sent?.(req);
    if (method === "GET") req.end();
  });
  try {
    // Gone before the answer starts, and gone in the middle of it.
    let req1;
    app.PAGES.get = async (k) => { const o = await get(k); req1.destroy(); await new Promise((r) => setTimeout(r, 30)); return o; };
    for (let i = 0; i < 20; i++) await leave("GET", VIEW, `/${id}`, {}, { sent: (r) => { req1 = r; } });
    app.PAGES.get = get;
    for (let i = 0; i < 20; i++) await leave("GET", VIEW, `/${id}`, {}, { answer: (r) => r.destroy() });
    const h = { cookie: xa.cookie, origin: APP, "x-treo": "1", "content-length": "100000" };
    for (let i = 0; i < 5; i++) await leave("POST", APP, "/api/pages", h, { sent: (r) => { r.write("<p>mot nua"); setTimeout(() => r.destroy(), 20); } });
    await new Promise((r) => setTimeout(r, 200));
  } finally { console.error = log; app.PAGES.get = get; }
  assert.ok(open() <= before + 2, `${before} -> ${open()} file đang mở`);
  assert.deepEqual(errors, []);
  assert.deepEqual(readdirSync(path.join(dir, "pages/tmp")), []);
  assert.deepEqual((await xa.usage()).today, 1);
  consistent();
});

test("các bản trước: giữ 5 bản, xem, khôi phục, xoá; người khác và người xem link không thấy", async () => {
  const su = await login("su@example.com"), la = await login("la@example.com"), chu = await login("chu@example.com");
  const { id } = (await su.upload("<p>ban 1")).json().page;
  for (let i = 2; i <= 8; i++) assert.equal((await su.replace(id, `<p>ban ${i}`)).status, 200);
  assert.deepEqual((await su.versions(id)).map((v) => v.version), [7, 6, 5, 4, 3]);
  const read = async (v) => (await su.send("GET", `/api/pages/${id}/versions/${v}/html`)).text;
  assert.equal(await read(4), "<p>ban 4");
  assert.match((await su.send("GET", `/api/pages/${id}/versions/4/html`)).headers["content-type"], /^text\/plain/);
  assert.equal((await su.send("GET", `/api/pages/${id}/versions/2/html`)).status, 404);
  const { version } = (await su.send("GET", "/api/pages")).json().pages.find((p) => p.id === id);
  assert.equal((await su.send("GET", `/api/pages/${id}/html?v=${version}`)).status, 200);
  assert.equal((await su.send("GET", `/api/pages/${id}/html?v=${version - 1}`)).status, 409); // never the new file under an old number

  const back = await su.send("POST", `/api/pages/${id}/versions/4/restore`);
  assert.equal(back.status, 200);
  assert.equal(back.json().page.version, 9);
  assert.ok((await view(id)).text.endsWith("ban 4"));
  assert.deepEqual((await su.versions(id)).map((v) => v.version), [8, 7, 6, 5, 3]);
  assert.equal((await su.send("POST", `/api/pages/${id}/versions/4/restore`)).status, 404);
  assert.equal((await su.send("POST", `/api/pages/${id}/versions/9/restore`)).status, 404, "bản đang dùng");
  assert.equal((await su.send("DELETE", `/api/pages/${id}/versions/7`)).status, 200);
  assert.equal((await su.send("DELETE", `/api/pages/${id}/versions/7`)).status, 404);
  consistent();

  for (const [m, p] of [["GET", ""], ["GET", "/8/html"], ["POST", "/8/restore"], ["DELETE", "/8"]]) assert.equal((await la.send(m, `/api/pages/${id}/versions${p}`)).status, 404);
  for (const p of ["versions", "versions/8/html"]) assert.notEqual((await call(VIEW, "GET", `/${id}/${p}`)).status, 200);

  // Taken down: the earlier files are evidence too.
  await chu.send("PATCH", `/api/pages/${id}`, { hidden: "thử" });
  assert.equal((await su.send("DELETE", `/api/pages/${id}/versions/8`)).status, 403);
  assert.equal((await su.send("POST", `/api/pages/${id}/versions/8/restore`)).status, 403);
  assert.equal((await su.replace(id, "x")).status, 403);
  assert.equal((await chu.send("GET", `/api/pages/${id}/versions/8/html`)).text, "<p>ban 8");
  await chu.send("DELETE", `/api/pages/${id}`);
  assert.ok(!files().some((f) => f.startsWith(id)));
  consistent();
});

test("trang bị gỡ giữa lúc đang thay file: file mới không vào được", async () => {
  const an = await login("an3@example.com"), chu = await login("chu@example.com");
  const { id } = (await an.upload("<p>xau")).json().page;
  const put = app.PAGES.put.bind(app.PAGES);
  app.PAGES.put = async (...a) => { const r = await put(...a); app.PAGES.put = put; await chu.send("PATCH", `/api/pages/${id}`, { hidden: "thử" }); return r; };
  assert.equal((await an.replace(id, "<p>da sach")).status, 409);
  assert.equal((await chu.send("GET", `/api/pages/${id}/html`)).text, "<p>xau");
  consistent();
});

test("nhiều thao tác cùng lúc trên cùng trang: không mất file, không lệch số đếm", async () => {
  const chu = await login("chu@example.com"); // no daily limit
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push((await chu.upload(`<p>${"a".repeat(i * 50)}`)).json().page.id);
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const codes = new Map();
  for (let round = 0; round < 25; round++) {
    await Promise.all(Array.from({ length: 10 }, async () => {
      const id = ids[rnd(3)], v = 1 + rnd(12 + round * 2), what = rnd(10);
      const r = what < 4 ? await chu.replace(id, `<p>${"b".repeat(rnd(400))}`)
        : what < 7 ? await chu.send("POST", `/api/pages/${id}/versions/${v}/restore`)
        : what < 9 ? await chu.send("DELETE", `/api/pages/${id}/versions/${v}`) : await chu.upload("<p>moi");
      codes.set(r.status, (codes.get(r.status) || 0) + 1);
      assert.ok([200, 201, 404, 409].includes(r.status), `${r.status} ${r.text}`);
    }));
    consistent();
    for (const id of ids) assert.equal((await view(id)).status, 200);
  }
  assert.ok(codes.get(200) > 30 && codes.get(409) > 5, JSON.stringify([...codes]));
  await Promise.all([chu.replace(ids[0], "<p>c"), chu.send("DELETE", `/api/pages/${ids[0]}`), chu.send("POST", "/api/pages/xoa", { ids }), chu.replace(ids[1], "<p>c")]);
  consistent();
});

test("hạn mức: đầy thì từ chối, thay bằng file nhỏ hơn vẫn được, kho chung đầy thì bản cũ nhường chỗ", async () => {
  const ky = await login("ky@example.com"), an = await login("an4@example.com"), chu = await login("chu@example.com");
  const { id, size } = (await ky.upload("<p>" + "x".repeat(5000))).json().page;
  const uid = sql("SELECT owner_id o FROM pages WHERE id = ?", id)[0].o;
  const real = sql("SELECT bytes n FROM usage WHERE user_id = ?", uid)[0].n;
  app.DB.raw.prepare("UPDATE usage SET bytes = ? WHERE user_id = ?").run(LIMITS.bytes + 100, uid);
  assert.equal((await ky.upload("<p>")).status, 507);
  assert.equal((await ky.replace(id, "<p>" + "y".repeat(6000))).status, 507);
  assert.equal((await ky.replace(id, "<p>nho")).status, 200);
  app.DB.raw.prepare("UPDATE usage SET bytes = bytes - ? WHERE user_id = ?").run(LIMITS.bytes + 100 - real, uid);
  consistent();
  assert.equal((await ky.send("POST", `/api/pages/${id}/versions/1/restore`)).json().page.size, size);
  consistent();

  // A full store: the oldest history goes first, but never that of a page taken down.
  const bad = (await an.upload("<p>" + "z".repeat(3000))).json().page.id;
  await an.replace(bad, "<p>sach");
  await chu.send("PATCH", `/api/pages/${bad}`, { hidden: "thử" });
  for (let i = 0; i < 3; i++) await ky.replace(id, "<p>" + String(i).repeat(2000));
  const history = sql("SELECT v.id, v.size FROM page_versions v JOIN pages p ON p.id = v.page_id WHERE p.hidden_at IS NULL ORDER BY v.id");
  const total = sql("SELECT bytes n FROM totals")[0].n;
  const drop = 2, need = history.slice(0, drop).reduce((n, v) => n + v.size, 0) - 1;
  app.DB.raw.prepare("UPDATE totals SET bytes = ?").run(QUOTA_BYTES);
  const file = "<p>" + "q".repeat(need - 3);
  const h = { cookie: ky.cookie, origin: APP, "x-treo": "1" };
  assert.equal((await call(APP, "POST", "/api/pages", { headers: { ...h, "transfer-encoding": "chunked" }, chunks: [file] })).status, 507, "không báo độ dài thì không được đẩy bản cũ của ai");
  assert.equal(sql("SELECT COUNT(*) n FROM page_versions v JOIN pages p ON p.id = v.page_id WHERE p.hidden_at IS NULL")[0].n, history.length);
  assert.equal((await ky.upload(file)).status, 201);
  const left = sql("SELECT v.id FROM page_versions v JOIN pages p ON p.id = v.page_id WHERE p.hidden_at IS NULL ORDER BY v.id").map((v) => v.id);
  assert.deepEqual(left, history.slice(drop).map((v) => v.id));
  assert.equal((await chu.versions(bad)).length, 1);
  app.DB.raw.prepare("UPDATE totals SET bytes = bytes - ?").run(QUOTA_BYTES - total);
  consistent();
});

test("file cố ý làm chậm không giữ chân máy chủ", async () => {
  const ut = await login("ut@example.com");
  const { secret } = (await ut.send("POST", "/api/keys", {})).json();
  const publish = (html) => call(APP, "POST", "/mcp", { headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_page", arguments: { html } } }) });
  const t = Date.now();
  for (const bad of ["<a".repeat(1e6), "<title".repeat(4e5) + ">", "<title>".repeat(4e5), "<title " + "<title ".repeat(3e5)]) assert.equal((await publish(bad)).status, 200);
  assert.equal((await ut.upload("<title".repeat(5e5))).status, 201);
  assert.ok(Date.now() - t < 4000, `mất ${Date.now() - t} ms`);
  for (const [html, name] of [["<TITLE lang=vi>\n Chào &amp; hỏi </TITLE >x", "Chào & hỏi"], ["<titlex>a</titlex><title>b</title>", "b"], ["<title>dở", "Không tên"], ["<p>", "Không tên"]])
    assert.equal((await ut.upload(html, { name: "" })).json().page.name, name);
});

test("trần dung lượng cho các bản trước của một tài khoản", async () => {
  const to = await login("to@example.com");
  const { id } = (await to.upload("<p>1")).json().page;
  for (let i = 0; i < 3; i++) await to.replace(id, "<p>" + String(i).repeat(1000));
  const uid = sql("SELECT owner_id o FROM pages WHERE id = ?", id)[0].o;
  const [newest] = sql("SELECT id, size FROM page_versions WHERE page_id = ? ORDER BY id DESC", id);
  // Pretend the newest one is as big as the whole allowance: nothing older fits beside it.
  app.DB.raw.prepare("UPDATE page_versions SET size = ? WHERE id = ?").run(HISTORY.bytes - 1003, newest.id);
  app.DB.raw.prepare("UPDATE totals SET bytes = bytes + ?").run(HISTORY.bytes - 1003 - newest.size);
  await to.replace(id, "<p>cuoi");
  assert.deepEqual(sql("SELECT v.size FROM page_versions v JOIN pages p ON p.id = v.page_id WHERE owner_id = ? ORDER BY v.id DESC", uid).map((v) => v.size), [1003, HISTORY.bytes - 1003]);
  consistent();
});

test("khoá API: tải lên và thay trang của mình, ngoài ra không được gì", async () => {
  const kim = await login("kim@example.com"), chu = await login("chu@example.com");
  const made = (await kim.send("POST", "/api/keys", { name: "Máy ở nhà" })).json();
  assert.match(made.secret, /^av_[\w-]{32}$/);
  assert.equal(made.key.hint, made.secret.slice(-4));
  assert.ok(!JSON.stringify(sql("SELECT * FROM api_keys")).includes(made.secret));
  const api = (method, p, body, headers = {}, key = made.secret) => call(APP, method, p, { headers: { authorization: `Bearer ${key}`, ...headers }, body });

  const up = await api("POST", "/api/pages", "<title>Từ máy</title><p>1");
  assert.equal(up.status, 201);
  const { id, url, name } = up.json().page;
  assert.equal(name, "Từ máy");
  assert.equal(url, `${VIEW}/${id}`);
  assert.equal((await api("POST", `/api/pages?name=${encodeURIComponent("Tên riêng")}&file=a.html`, "<p>x")).json().page.name, "Tên riêng");
  assert.equal((await api("PUT", `/api/pages/${id}`, "<p>2")).json().page.version, 2);
  assert.equal((await api("GET", `/api/pages/${id}/html`)).text, "<p>2");
  assert.equal((await api("GET", "/api/pages")).json().pages.length, 2);

  // A leaked key can't push out what the person uploaded.
  await kim.replace(id, "<p>của tôi");
  for (let i = 0; i < 8; i++) assert.equal((await api("PUT", `/api/pages/${id}`, `<p>khoá ${i}`)).status, 200);
  assert.deepEqual(sql("SELECT by_key k, COUNT(*) n FROM page_versions WHERE page_id = ? GROUP BY by_key", id).map((r) => [r.k, r.n]), [[0, 1], [1, 5]]);
  const kept = sql("SELECT version v FROM page_versions WHERE page_id = ? AND by_key = 0", id)[0].v;
  assert.equal((await kim.send("GET", `/api/pages/${id}/versions/${kept}/html`)).text, "<p>của tôi");
  consistent();

  for (const [m, p] of [["GET", "/api/me"], ["GET", "/api/keys"], ["POST", "/api/keys"], ["DELETE", `/api/keys/${made.key.id}`], ["DELETE", `/api/pages/${id}`], ["PATCH", `/api/pages/${id}`],
    ["POST", "/api/pages/xoa"], ["GET", `/api/pages/${id}/versions`], ["POST", `/api/pages/${id}/versions/1/restore`], ["POST", "/api/logout-all"], ["GET", "/api/admin/stats"]]) {
    assert.equal((await api(m, p, m === "GET" || m === "DELETE" ? undefined : "{}")).status, 403, `${m} ${p}`);
  }
  // With a key in the request the cookie counts for nothing, so a wrong key can't fall back on it.
  assert.equal((await api("GET", "/api/pages", undefined, { cookie: kim.cookie }, `av_${"x".repeat(32)}`)).status, 401);
  assert.equal((await call(APP, "POST", "/api/pages", { headers: { authorization: "Basic abc", cookie: kim.cookie }, body: "<p>" })).status, 401);

  // An owner's key is no master key.
  const boss = (await chu.send("POST", "/api/keys", {})).json();
  assert.equal(boss.key.name, "Không tên");
  assert.equal((await api("GET", `/api/pages/${id}/html`, undefined, {}, boss.secret)).status, 404);
  assert.equal((await api("PUT", `/api/pages/${id}`, "<p>", {}, boss.secret)).status, 404);
  assert.equal((await api("GET", "/api/admin/stats", undefined, {}, boss.secret)).status, 403);

  const boss_id = sql("SELECT user_id u FROM api_keys WHERE id = ?", boss.key.id)[0].u;
  app.DB.raw.prepare("INSERT INTO upload_days (user_id, day, n) VALUES (?1, date('now'), 30) ON CONFLICT DO UPDATE SET n = 30").run(boss_id);
  assert.equal((await api("POST", "/api/pages", "<p>", {}, boss.secret)).status, 429); // nor is it free of the daily limit
  assert.equal((await chu.upload("<p>")).status, 201);

  await chu.send("PATCH", `/api/pages/${id}`, { hidden: "thử" });
  assert.equal((await api("PUT", `/api/pages/${id}`, "<p>")).status, 403);
  assert.ok((await kim.send("GET", "/api/keys")).json().keys[0].lastUsedAt > 0);
  assert.equal((await chu.send("DELETE", `/api/keys/${made.key.id}`)).status, 200); // someone else's key: nothing happens
  assert.equal((await api("GET", "/api/pages")).status, 200);
  const uid = sql("SELECT user_id u FROM api_keys WHERE id = ?", made.key.id)[0].u;
  await chu.send("POST", `/api/admin/users/${uid}/ban`, {});
  assert.equal((await api("GET", "/api/pages")).status, 403);
  await chu.send("POST", `/api/admin/users/${uid}/unban`, {});
  const again = await login("kim@example.com");
  const codes = await Promise.all(Array.from({ length: 12 }, () => again.send("POST", "/api/keys", { name: "x" }).then((r) => r.status)));
  assert.equal(codes.filter((c) => c === 201).length, 9);
  await again.send("DELETE", `/api/keys/${made.key.id}`);
  assert.equal((await api("GET", "/api/pages")).status, 401);
  consistent();
});

test("MCP: giao thức 2026-07-28 và bản cũ, cùng một địa chỉ", async () => {
  const mai = await login("mai@example.com");
  const { secret } = (await mai.send("POST", "/api/keys", { name: "AI" })).json();
  const V = "2026-07-28", M = "io.modelcontextprotocol/";
  const post = (body, headers = {}) => call(APP, "POST", "/mcp", { headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", accept: "application/json, text/event-stream", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  const now = (method, params = {}, { meta = {}, headers = {}, notify } = {}) => post(
    { jsonrpc: "2.0", ...(!notify && { id: 1 }), method, params: { ...params, _meta: { [`${M}protocolVersion`]: V, [`${M}clientCapabilities`]: {}, [`${M}clientInfo`]: { name: "thu", version: "1" }, ...meta } } },
    { "mcp-protocol-version": V, "mcp-method": method, ...(params.name && { "mcp-name": params.name }), ...headers });
  const tool = (name, args = {}, o) => now("tools/call", { name, arguments: args }, o);

  const hello = (await now("server/discover")).json().result;
  assert.equal(hello.resultType, "complete");
  assert.ok(hello.supportedVersions.includes(V) && hello.ttlMs >= 0 && hello.cacheScope === "public");
  const list = (await now("tools/list")).json().result;
  assert.deepEqual(list.tools.map((t) => t.name), ["publish_page", "list_pages", "get_page"]);

  const made = JSON.parse((await tool("publish_page", { html: "<title>Từ AI</title><h1>Chào" })).json().result.content[0].text);
  assert.equal(made.name, "Từ AI");
  assert.ok((await view(made.id)).text.endsWith("<h1>Chào"));
  const next = JSON.parse((await tool("publish_page", { html: "<h1>Sửa", id: made.id })).json().result.content[0].text);
  assert.equal(next.version, 2);
  assert.equal(next.url, made.url);
  assert.equal((await tool("get_page", { id: made.id })).json().result.content[1].text, "<h1>Sửa");
  assert.equal(JSON.parse((await tool("list_pages")).json().result.content[0].text).length, 1);
  const bad = (await tool("publish_page", { html: "/Users/ai/trang.html" })).json().result;
  assert.equal(bad.isError, true);
  const other = (await (await login("an@example.com")).upload(HTML)).json().page.id;
  assert.equal((await tool("get_page", { id: other })).json().result.isError, true);
  assert.equal((await tool("publish_page", { html: "<p>", id: other })).json().result.isError, true);

  const err = async (r, status, code) => { const x = await r; assert.equal(x.status, status); assert.equal(x.json().error.code, code); return x.json().error; };
  await err(now("tools/list", {}, { headers: { "mcp-method": "tools/call" } }), 400, -32020);
  await err(tool("list_pages", {}, { headers: { "mcp-name": "get_page" } }), 400, -32020);
  await err(now("tools/list", {}, { headers: { "mcp-protocol-version": "2025-11-25" } }), 400, -32020);
  const later = await err(now("tools/list", {}, { meta: { [`${M}protocolVersion`]: "2099-01-01" }, headers: { "mcp-protocol-version": "2099-01-01" } }), 400, -32022);
  assert.ok(later.data.supported.includes(V) && later.data.requested === "2099-01-01");
  await err(now("tools/list", {}, { meta: { [`${M}clientCapabilities`]: undefined } }), 400, -32602);
  await err(now("resources/list"), 404, -32601);
  await err(tool("khong_co"), 400, -32602);
  await err(post("{hỏng"), 400, -32700);
  assert.equal((await tool("list_pages", {}, { headers: { "mcp-name": `=?base64?${Buffer.from("list_pages").toString("base64")}?=` } })).status, 200);
  const note = await now("notifications/cancelled", {}, { notify: true });
  assert.equal(note.status, 202);
  assert.equal(note.text, "");

  const init = (await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "cu", version: "1" } } })).json().result;
  assert.equal(init.protocolVersion, "2025-06-18");
  assert.equal((await post({ jsonrpc: "2.0", method: "notifications/initialized" }, { "mcp-protocol-version": "2025-06-18" })).status, 202);
  assert.equal((await post({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { "mcp-protocol-version": "2025-06-18" })).json().result.tools.length, 3);
  assert.deepEqual((await post([{ jsonrpc: "2.0", id: 3, method: "ping" }, { jsonrpc: "2.0", method: "notifications/x" }])).json(), [{ jsonrpc: "2.0", id: 3, result: {} }]);
  assert.equal((await post({ jsonrpc: "2.0", id: 4, method: "ping" }, { "mcp-protocol-version": "1999-01-01" })).status, 400);

  assert.equal((await call(APP, "GET", "/mcp")).status, 405);
  assert.equal((await post({}, { origin: "https://la.example" })).status, 403);
  const none = await call(APP, "POST", "/mcp", { headers: { cookie: mai.cookie, origin: APP, "x-treo": "1" }, body: "{}" });
  assert.equal(none.status, 401);
  assert.equal(none.headers["www-authenticate"], "Bearer");
  consistent();
});

test("bản sao lưu đủ file dù có trang bị xoá giữa chừng, và mở lại được", async () => {
  const { snapshot } = await import("../server/backup.js");
  const an = await login("an2@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  await an.replace(id, "<p>hai");
  const ok = snapshot(dir);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.missing, []);
  // The worst moment: the database is copied, then the page goes before its file is. To the backup that is a row whose
  // file sits in trash/, so make one.
  const row = app.DB.raw.prepare("SELECT * FROM pages WHERE id = ?").get(id), key = row.body_key.slice(2);
  await an.send("DELETE", `/api/pages/${id}`);
  assert.ok(!files().includes(key));
  app.DB.raw.prepare(`INSERT INTO pages (${Object.keys(row)}) VALUES (${Object.keys(row).map(() => "?")})`).run(...Object.values(row));
  const late = snapshot(dir);
  assert.equal(late.ok, true);
  assert.ok(readdirSync(path.join(late.out, "pages/p")).includes(key));
  app.DB.raw.prepare("DELETE FROM pages WHERE id = ?").run(id);
  const night = (i, more) => snapshot(dir, { now: new Date(Date.now() + i * 86400_000), ...more });
  for (let i = 1; i <= 16; i++) night(i);
  assert.equal(readdirSync(path.join(dir, "backups")).length, 14);
  night(17, { minFree: Infinity });
  assert.equal(readdirSync(path.join(dir, "backups")).length, 3, "đĩa sắp đầy thì chỉ giữ ba bản mới nhất");

  // Restore for real: a server started on the copy serves the page as it was.
  const copy = createApp({ ...env, DATA_DIR: ok.out.replace(/[^/]+$/, readdirSync(path.join(dir, "backups"))[0]) });
  await new Promise((r) => copy.server.listen(0, "127.0.0.1", r));
  assert.equal(copy.PAGES.keys().length, copy.DB.raw.prepare("SELECT (SELECT COUNT(*) FROM pages) + (SELECT COUNT(*) FROM page_versions) n").get().n, "bản sao chỉ có đúng file cần");
  assert.deepEqual(sql("SELECT COUNT(*) n FROM page_versions"), copy.DB.raw.prepare("SELECT COUNT(*) n FROM page_versions").all());
  const live = app.DB.raw.prepare("SELECT id FROM pages WHERE hidden_at IS NULL AND pass_check IS NULL LIMIT 1").get().id;
  const res = await new Promise((r) => http.get({ port: copy.server.address().port, host: "127.0.0.1", path: `/${live}`, agent: false, headers: { host: "127.0.0.1:4001" } }, r));
  res.resume();
  assert.equal(res.statusCode, 200);
  await copy.close();
});

test("hai ngôn ngữ: theo trình duyệt, cookie thắng, không nói gì thì tiếng Việt", async () => {
  const err = async (headers) => (await call(APP, "GET", "/api/me", { headers })).json().error;
  assert.match(await err({}), /^Bạn chưa đăng nhập/);
  assert.match(await err({ "accept-language": "en-US,en;q=0.9" }), /^You aren't signed in/);
  assert.match(await err({ "accept-language": "en-US,en;q=0.9,vi;q=0.8" }), /^Bạn chưa đăng nhập/);
  assert.match(await err({ "accept-language": "vi-VN", cookie: "x=1; lang=en" }), /^You aren't signed in/);
  assert.match(await err({ "accept-language": "en", cookie: "lang=vi" }), /^Bạn chưa đăng nhập/);

  // Two requests at once each keep their own language.
  const both = await Promise.all(Array.from({ length: 20 }, (_, i) => call(VIEW, "GET", "/khongcotrang", { headers: { "accept-language": i % 2 ? "en" : "vi" } })));
  both.forEach((r, i) => assert.ok(r.status === 404 && r.text.includes(i % 2 ? '<html lang="en">' : '<html lang="vi">') && r.text.includes(i % 2 ? "This page isn't here" : "Trang này không còn ở đây")));

  // Refusals from deep inside an upload speak it too.
  const bo = await login("bo@example.com");
  const empty = await bo.send("POST", "/api/pages", "", { "accept-language": "en", "x-meta": "%7B%7D" });
  assert.equal(empty.json().error, "The file is empty.");
  app.DB.raw.prepare("INSERT INTO upload_days (user_id, day, n) SELECT id, ?, ? FROM users WHERE email = 'bo@example.com' ON CONFLICT (user_id, day) DO UPDATE SET n = excluded.n").run(new Date().toISOString().slice(0, 10), LIMITS.perDay);
  const many = await bo.send("POST", "/api/pages", HTML, { "accept-language": "en" });
  assert.equal(many.status, 429);
  assert.match(many.json().error, /^You can upload up to 30 times a day/);
  consistent();
});

test("đổi ngôn ngữ ở trang xem: đặt cookie, chỉ quay về trang của chính host này", async () => {
  const an = await login("an@example.com");
  const { id } = (await an.upload(HTML)).json().page;
  await an.send("PATCH", `/api/pages/${id}`, { pass: { salt: "c2FsdA==", proof: "bi-mat" } });
  const gate = await view(id, { "accept-language": "en" });
  assert.ok(gate.text.includes("This page needs a password") && gate.text.includes(`/_treo/lang?to=vi&amp;ve=%2F${id}`));
  const go = (q) => call(VIEW, "GET", `/_treo/lang?${q}`);
  const r = await go(`to=vi&ve=%2F${id}`);
  assert.equal(r.status, 303);
  assert.equal(r.headers.location, `/${id}`);
  assert.match(r.headers["set-cookie"][0], /^lang=vi; Path=\//);
  assert.ok((await view(id, { "accept-language": "en", cookie: r.headers["set-cookie"][0].split(";")[0] })).text.includes("Trang này cần mật khẩu"));
  for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "/a/b", "/a%0d%0ax:1", "javascript:alert(1)", ""]) assert.equal((await go(`to=en&ve=${bad.includes("%") ? bad : encodeURIComponent(bad)}`)).headers.location, "/", bad);
  assert.match((await go("to=<x>&ve=%2Fa")).headers["set-cookie"][0], /^lang=vi;/);
});

test("hạn dùng: đặt, hết hạn thì link đóng và nói đúng ngày theo từng ngôn ngữ, bỏ thì mở lại", async () => {
  const an = await login("an@example.com");
  const { id } = (await an.upload(HTML)).json().page, at = Date.now() + 86400_000;
  assert.equal((await an.send("PATCH", `/api/pages/${id}`, { expiresAt: at })).json().page.expiresAt, at);
  assert.equal((await view(id)).status, 200);
  assert.equal((await an.send("PATCH", `/api/pages/${id}`, { expiresAt: -1 })).status, 400);
  await an.send("PATCH", `/api/pages/${id}`, { expiresAt: Date.UTC(2026, 0, 2, 3, 4) });
  const en = await view(id, { "accept-language": "en" });
  assert.equal(en.status, 410);
  assert.match(en.text, /until 2 Jan 2026, 10:04 \(Vietnam time\)/);
  assert.match((await view(id)).text, /chỉ xem được đến .*2026.* \(giờ Việt Nam\)/);
  assert.equal((await an.send("PATCH", `/api/pages/${id}`, { expiresAt: null })).json().page.expiresAt, null);
  assert.equal((await view(id)).status, 200);
});
