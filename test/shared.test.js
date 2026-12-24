// The pure functions both sites share.
import assert from "node:assert/strict";
import { test } from "node:test";
import { preludeOffset, withPrelude } from "../shared/prelude.js";
import { cookie, ID_RE, newId, visitor } from "../shared/lib.js";

const latin1 = (s) => new TextDecoder("latin1").decode(new TextEncoder().encode(s)); // how the viewer reads the first bytes

test("script chèn ngay sau doctype, kể cả khi có chú thích, khai báo xml hay BOM đứng trước", () => {
  const D = "<!doctype html>";
  for (const lead of ["", "\n  ", "<!-- a -->", "<!--a--> <!--b-->\n", "<!-->", "<!--->", "<!-- a --!>", '<?xml version="1.0" encoding="utf-8"?>\n', '<?xml version="1.0"?><!-- x -->\n']) {
    assert.equal(preludeOffset(lead + D + "<html>"), (lead + D).length, JSON.stringify(lead));
  }
  assert.equal(preludeOffset(latin1("\ufeff" + D)), 3 + D.length, "BOM đọc theo byte");
  const old = '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0//EN" "x.dtd">';
  assert.equal(preludeOffset(old + "<html>"), old.length);
});

test("không có doctype thì chèn ở đầu, sau BOM", () => {
  for (const s of ["<html>", "chữ <!doctype html>", "<!-- chưa đóng <!doctype html>", "<p><!-- a --><!doctype html>", ""]) assert.equal(preludeOffset(s), 0, s);
  assert.equal(preludeOffset(latin1("\ufeff<html>")), 3);
  assert.ok(withPrelude("<p>x").startsWith("<script>"));
});

test("đầu trang toàn chú thích không làm treo máy chủ", () => {
  for (const s of ["<!---->".repeat(9000), "<!-- ".repeat(13000), " \n".repeat(32000), "<!-->".repeat(13000), "<!".repeat(32000), "<?".repeat(32000), "<!--a--!".repeat(8000)]) {
    const t = performance.now();
    preludeOffset(s);
    const ms = performance.now() - t;
    assert.ok(ms < 100, `${JSON.stringify(s.slice(0, 12))}… mất ${ms.toFixed(0)} ms`);
  }
});

test("cookie: trùng tên hay mã hoá hỏng thì coi như không có", () => {
  const req = (c) => ({ headers: new Headers(c ? { cookie: c } : {}) });
  assert.equal(cookie(req("a=1; b=%C3%A1"), "b"), "á");
  assert.equal(cookie(req("a=1; a=2"), "a"), null);
  assert.equal(cookie(req("a=%E0%A4%A"), "a"), null);
  assert.equal(cookie(req(), "a"), null);
});

test("id: trang mới dài 10 ký tự, link cũ 8 ký tự vẫn hợp lệ", () => {
  assert.match(newId(), /^[a-hjkmnp-z2-9]{10}$/);
  assert.ok(ID_RE.test(newId()) && ID_RE.test("abcdefgh"));
  for (const bad of ["abcdefg", "abcdefghj", "abcdefghjkm", "abcdefg0", "ABCDEFGH", "abcdefgh\n"]) assert.ok(!ID_RE.test(bad), bad);
});

test("một nhà mạng IPv6 cấp cả dải /64 cho một người, nên cả dải tính là một", () => {
  const who = (ip) => visitor({ headers: new Headers(ip ? { "cf-connecting-ip": ip } : {}) });
  assert.equal(who("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), who("2001:0db8:0001:0002::1"));
  assert.notEqual(who("2001:db8:1:2::1"), who("2001:db8:1:3::1"));
  assert.equal(who("2001:db8::1"), who("2001:DB8:0:0:ffff::2"));
  assert.notEqual(who("1.2.3.4"), who("1.2.3.5"));
  assert.equal(who("::ffff:1.2.3.4"), "::ffff:1.2.3.4");
  assert.equal(who(""), "local");
  for (const junk of ["::::", ":", "1:2:3:4:5:6:7:8:9::1", "x"]) assert.equal(typeof who(junk), "string");
});
