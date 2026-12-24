// What the browser does to a file before uploading it: telling formats apart, converting them, writing other files in.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { JSDOM } from "jsdom";

registerHooks({ resolve: (spec, ctx, next) => next(/^\.\/\w+$/.test(spec) && ctx.parentURL?.includes("/web/src/") ? `${spec}.ts` : spec, ctx) }); // Vite finds "./html" without its extension
globalThis.DOMParser = new JSDOM().window.DOMParser;
globalThis.FileReader = class { async readAsDataURL(b) { this.result = `data:;base64,${Buffer.from(await b.arrayBuffer()).toString("base64")}`; this.onload(); } };

const { gallery, kindOf, linksTo, site, sniff, sourceOf, TABLE_JS, toPage, withoutSource } = await import("../web/src/lib/convert.ts");
const { decodeHtml, needsMark } = await import("../web/src/lib/html.ts");
const { build, bundlesFrom, pasted } = await import("../web/src/lib/bundle.ts");
const { withoutExif } = await import("../web/src/lib/images.ts");

const files = (o) => Object.entries(o).map(([path, body]) => ({ path, file: new File([body], path.split("/").pop()) }));
const names = (r) => r.bundles.map((b) => `${b.kind}:${b.pages.map((p) => p.path).join("+")}`);
const made = async (o) => { const { bundles } = await bundlesFrom(files(o)); return build(bundles[0]); };
const decode = (url) => Buffer.from(url.split(",")[1], "base64").toString();
const importMap = (html) => JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]).imports;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test("format is told by the extension, or for pasted text by what it looks like", () => {
  assert.deepEqual(["a.MD", "x/y.tsx", "b.csv", "c.jsonl", "d.py", "e.svg", "f.pdf", "README"].map(kindOf), ["md", "react", "table", "json", "code", "image", null, null]);
  const is = (t) => sniff(t).kind;
  assert.equal(is("<!doctype html><p>x"), "html");
  assert.equal(is("<div class=a>x</div>"), "html");
  assert.equal(is('<svg xmlns="http://www.w3.org/2000/svg"/>'), "html");
  assert.equal(is("# Tiêu đề\n\nĐoạn có <b>chữ đậm</b> và </p> lạc"), "md");
  assert.equal(is('{"a": [1, 2]}'), "json");
  assert.equal(is("{ không phải json"), "md");
  assert.equal(is('import { useState } from "react";\nexport default function App() { return <div/>; }'), "react");
  assert.equal(is("export default function App() {\n  return (\n    <main>x</main>\n  );\n}"), "react");
  assert.equal(is("Tên\tTuổi\nAn\t30"), "table", "copied out of a spreadsheet");
  assert.equal(is("a,b,c\n1,2,3\n4,5,6"), "table");
  assert.equal(is("Chào bạn, hôm nay trời đẹp.\nMình đi chơi nhé, cà phê, rồi về."), "md");
  assert.equal(is("Chỉ một dòng chữ"), "md");
  assert.deepEqual(sniff("```html\n<h1>x</h1>\n```"), { kind: "html", text: "<h1>x</h1>" }, "the fence around a whole answer comes off");
  assert.deepEqual(sniff("```jsx\nconst A = 1\n```"), { kind: "react", text: "const A = 1" });
  assert.equal(sniff("```js\nlet a\n```\nrồi\n```js\nlet b\n```").kind, "md", "two code blocks are a text with code in it");
});

test("Markdown: GitHub's heading ids, scrolling tables, diagrams, and the text kept for editing", async () => {
  const text = "---\ntitle: Từ đầu trang\n---\n## Cài đặt & chạy\n## Cài đặt & chạy\n\n|a|b|\n|-|-|\n|1|2|\n\n```mermaid\ngraph TD; A-->B\n```\n\n</script><script>alert(1)\r\n";
  const html = await toPage("md", "ghi-chu.md", text);
  assert.match(html, /<title>Từ đầu trang<\/title>/);
  assert.match(html, /<h2 id="cài-đặt--chạy">Cài đặt &amp; chạy<\/h2>\s*<h2 id="cài-đặt--chạy-1">/);
  assert.match(html, /<div class="scroll"><table>/);
  assert.match(html, /<pre class="mermaid">graph TD; A--&#62;B<\/pre>/);
  assert.match(html, /mermaid@\d+\.\d+\.\d+\//, "a diagram library at a fixed version");
  assert.deepEqual(sourceOf(html), { kind: "md", name: "ghi-chu.md", text: text.replace("\r", "") });
  assert.equal(sourceOf(withoutSource(html)), null);
  assert.match(await toPage("md", "a.md", "# Chào **bạn**"), /<title>Chào bạn<\/title>/);
  assert.match(await toPage("md", "a.md", "không có tiêu đề"), /<title>a<\/title>/);
  assert.doesNotMatch(await toPage("md", "a.md", "x"), /mermaid@/, "only pages with a diagram load the library");
});

const cdn = async (u) => { const p = /esm\.sh\/((?:@[^/]+\/)?[^/?@]+)/.exec(u)[1]; return p === "khong-co" ? new Response("", { status: 404 }) : new Response(`/* esm.sh - ${p}@1.2.3 */`); };
const react = (text, near = {}, get = cdn) => toPage("react", "App.tsx", text, async (r) => near[r] ?? null, get);

test("React: imports are resolved, code samples are not mistaken for them", async () => {
  const html = await react('"use client"; import Card from "./Card"; import css from "./a.module.css";\nimport { motion } from "framer-motion";\nconst sample = `\nimport nope from "./nope";\n`; // import b from "./b"\nconst L = React.lazy(() => import("./Lazy"));\nexport default function App() { return <motion.div className="p-4"><Card/>{sample}{css.x}</motion.div>; }', {
    "./Card": { path: "Card.tsx", code: 'import App from "./App";\nexport default () => <b>{typeof App}</b>;' }, "./App": { path: "App.tsx", code: "" },
    "./a.module.css": { path: "a.module.css", css: ".x{color:red}" }, "./Lazy": { path: "Lazy.jsx", code: "export default () => <i/>;" },
  });
  const map = importMap(html), app = decode(map["~/App.tsx"]);
  assert.match(app, /import Card from "~\/Card\.tsx"/);
  assert.match(app, /import\("~\/Lazy\.jsx"\)/);
  assert.match(app, /import nope from "\.\/nope"/, "the sample is still what it was");
  assert.match(app, /^import \* as React from "react";/, "React. is used without being imported");
  assert.equal(map["framer-motion"], "https://esm.sh/framer-motion@1.2.3?external=react,react-dom", "today's version, written down");
  assert.match(decode(map["~/Card.tsx"]), /from "~\/App\.tsx"/, "files that import each other don't loop");
  assert.match(html, /\.x\{color:red\}/);
  assert.match(html, /cdn\.tailwindcss\.com\/3/);
  assert.doesNotMatch(await react('export default () => <p className="tieu-de">x</p>'), /tailwindcss/);
  assert.match(importMap(await react('import a from "zod"; export default () => <p>{a}</p>', {}, async () => { throw new TypeError("offline"); })).zod, /esm\.sh\/zod\?/);
});
test("React: says what is missing instead of making a blank page", async () => {
  const fails = (text, why) => assert.rejects(react(text), (e) => e.constructor.name === "Refusal" && why.test(e.message));
  await fails('import A from "./A";\nexport default () => <A/>', /gọi “\.\/A” nhưng file đó chưa được chọn cùng/);
  await fails('import { cn } from "@/lib/utils";\nexport default () => <p className={cn("a")}/>', /@\/lib\/utils/);
  await fails('import x from "khong-co";\nexport default () => <p>{x}</p>', /Không tìm thấy thư viện “khong-co”/);
  await fails("const a = 1", /export default/);
  await fails("export default () => <p>", /Không đọc được App\.tsx/);
  assert.match(decode(importMap(await react("function App() { return <p/>; }"))["~/App.tsx"]), /export default App;/);
  assert.doesNotMatch(await react('import { createRoot } from "react-dom/client";\ncreateRoot(document.body).render(<p/>);'), /import App from/, "a file that mounts itself is only loaded");
});

test("tables: separators, quotes and Vietnamese numbers", () => {
  const { rowsOf, numberOf, isDotted } = new Function(`${TABLE_JS};return{rowsOf,numberOf,isDotted}`)();
  assert.deepEqual(rowsOf('\ufeffa,b\n"x, y","dòng 1\ndòng 2"\r\n"nói ""chào""",2\n\n'), [["a", "b"], ["x, y", "dòng 1\ndòng 2"], ['nói "chào"', "2"]]);
  assert.deepEqual(rowsOf("sep=;\na;b\n1,5;2"), [["a", "b"], ["1,5", "2"]]);
  assert.deepEqual(rowsOf("a\tb\n1\t2"), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(["1.234.567,5", "1,234,567.5", "12%", "-3,5", "1,500", "50.000 ₫", "0,5"].map((x) => numberOf(x)), [1234567.5, 1234567.5, 12, -3.5, 1500, 50, 0.5]);
  assert.ok(["0901234567", "abc", "1.2.x", ""].every((x) => Number.isNaN(numberOf(x))), "phone numbers and words stay text");
  assert.equal(numberOf("50.000 ₫", true), 50000);
  assert.ok(isDotted(["1.500", "900", "12.000.000"]));
  assert.ok(!isDotted(["1.500", "2.5"]) && !isDotted(["0.125"]));
});
test("JSON that can't be read is shown as text; one value per line is a list", async () => {
  assert.equal(sourceOf(await toPage("json", "a.json", '{"a":1}')).kind, "json");
  assert.equal(sourceOf(await toPage("json", "a.json", '{"a":1}\n{"a":2}\n')).kind, "json");
  assert.equal(sourceOf(await toPage("json", "a.json", '{"a":1,}')).kind, "code");
});
test("every converted page carries a script the browser can read", async () => {
  for (const [kind, text] of [["table", "a,b\n1,2"], ["json", "[1]"], ["code", "x </script> y"], ["text", "chữ"], ["md", "# x"], ["react", "export default () => <p/>"]]) {
    const doc = new JSDOM(await toPage(kind, `t.${kind}`, text, undefined, cdn)).window.document;
    for (const s of doc.querySelectorAll("script:not([type])")) new Function(s.textContent);
    assert.equal(JSON.parse(doc.querySelector("#anyview-source").textContent), text);
  }
  assert.match(gallery("Ảnh", [{ name: "a/1.png", url: "data:," }, { name: "2.png", url: "data:," }]), /<figcaption>2\.png/);
});

test("bytes become text: real UTF-8 wins over a wrong label, old Vietnamese files still read", () => {
  const read = (x) => decodeHtml(Uint8Array.from(typeof x === "string" ? Buffer.from(x) : x).buffer);
  assert.deepEqual(read('<meta charset="windows-1252"><p>Tiếng Việt'), { html: '<meta charset="windows-1252"><p>Tiếng Việt', charset: "utf-8" });
  assert.equal(read([...Buffer.from('<meta charset="windows-1258">'), 0x54, 0x69, 0xea, 0xec, 0x6e, 0x67]).html.slice(-5), "Tiếng");
  assert.equal(read([0x54, 0x69, 0xea, 0xec, 0x6e, 0x67]).html, "Tiếng", "no label at all");
  assert.equal(read([...Buffer.from('<meta charset="iso-2022-jp">'), 0x1b, 0x24, 0x42, 0x24, 0x22, 0x1b, 0x28, 0x42]).html.slice(-1), "あ");
  assert.equal(read('<meta charset="utf-16"><p>abc').html.slice(-3), "abc");
  assert.equal(read([0xff, 0xfe, 0x41, 0]).html, "A");
  assert.match(read([...Buffer.from("<meta charset=utf-8>a"), 0xe1, 0x20]).note, /ký tự hỏng/);
  assert.equal(needsMark('<meta charset="windows-1252">'), true);
  assert.equal(needsMark('<meta charset="UTF-8">') || needsMark("<p>"), false);
});

test("pasted text gets a name worth showing", async () => {
  const name = (kind, text) => pasted(kind, text).name;
  assert.equal(name("md", "\n## Kế hoạch **tuần** 1/2\nabc"), "Kế hoạch tuần 1 2.md");
  assert.equal(name("react", "export default function BangGia() {}"), "BangGia.jsx");
  assert.equal(name("table", "a\tb\n1\t2"), "Trang dán.tsv");
  assert.equal((await build(pasted("html", "<h1>Thực đơn <b>tháng 1</b></h1>"))).meta.name, "Thực đơn tháng 1");
  assert.equal((await build(pasted("html", "<title>Có tên</title><h1>x</h1>"))).meta.name, "Có tên");
  assert.equal(pasted("md", "# x", "cu.md").name, "cu.md", "an edited page keeps its file name");
});

test("one drop: which files are pages and which belong to them", async () => {
  const of = async (o) => names(await bundlesFrom(files(o)));
  assert.deepEqual(await of({ "a.html": "x", "b.html": "y" }), ["html:a.html", "html:b.html"]);
  assert.deepEqual(await of({ "web/index.html": "", "web/README.md": "", "web/app.jsx": "" }), ["html:web/index.html"], "in a folder, HTML is the page");
  assert.deepEqual(await of({ "a.html": "", "note.md": "", "so-lieu.csv": "a,b" }), ["html:a.html", "md:note.md", "table:so-lieu.csv"], "picked one by one, each is a page");
  assert.deepEqual(await of({ "App.jsx": 'import "./Card"', "Card.jsx": "" }), ["react:App.jsx"], "a file another one imports isn't a page");
  assert.deepEqual(await of({ "p/src/main.tsx": 'import App from "./App"', "p/src/App.tsx": "", "p/src/Old.tsx": "" }), ["react:p/src/main.tsx"]);
  assert.deepEqual(await of({ "b.png": PNG, "a.png": PNG, "x.py": "print()" }), ["image:a.png+b.png", "code:x.py"], "pictures share a page");
  assert.deepEqual(await of({ "p/package.json": "{}", "p/index.html": '<script type=module src="/src/main.tsx">', "p/dist/index.html": "x", "p/dist/a.js": "" }), ["html:p/dist/index.html"], "what the build step made");
  assert.deepEqual(await of({ "p/node_modules/x/index.html": "", "p/.git/a.html": "", "p/a.html": "" }), ["html:p/a.html"]);
  await assert.rejects(of({ "p/package.json": "{}", "p/src/App.tsx": "" }), /npm run build/);
  await assert.rejects(of({ "a.pdf": "" }), /Chưa mở được a\.pdf/);
  const left = await bundlesFrom(files({ "a.html": '<img src="b.png">', "b.png": PNG, "la.png": PNG }));
  assert.deepEqual(left.skipped, ["la.png"], "files no page mentions are reported");
});

test("files that came along are written into the page", async () => {
  const r = await made({
    "w/index.html": '<link rel=stylesheet href="css/a.css"><img src="img/a.png" alt="img/a.png"><script src="/app.js" integrity="sha384-x"></script><img src="mat.png"><script>const f = { name: "so.json", url: "so.json" }</script>',
    "w/css/a.css": 'b{background:url("../img/a.png")}', "w/img/a.png": PNG, "w/app.js": 'document.images[0].src = "img/a.png"', "w/so.json": "{}",
  });
  assert.equal(r.inlined, 4);
  const doc = new JSDOM(r.html).window.document, png = `data:image/png;base64,${PNG.toString("base64")}`;
  assert.equal(doc.images[0].src, png);
  assert.equal(doc.images[0].alt, "img/a.png", "wording stays wording");
  assert.equal(decode(doc.querySelector("link").href), `b{background:url("${png}")}`);
  assert.equal(decode(doc.querySelector("script[src]").src), `document.images[0].src = "${png}"`, "paths inside scripts too");
  assert.equal(doc.querySelector("script[integrity]"), null);
  assert.match(r.html, /name: "so\.json", url: "data:application\/json/);
  assert.deepEqual(r.meta.missing, ["mat.png"]);
  await assert.rejects(made({ "p/index.html": '<script type="module" src="/src/main.tsx"></script>' }), /npm run build/);
});
test("a built site split into chunks that import each other", async () => {
  const r = await made({
    "d/index.html": '<!doctype html><html><head><link rel="modulepreload" href="/assets/b.js"><script type="module" crossorigin src="/assets/a.js"></script></head><body><script type="module">import { x } from "./assets/b.js";</script></body></html>',
    "d/assets/a.js": 'export const y = 1; import("./b.js"); const logo = "/assets/l.png";', "d/assets/b.js": 'import { y } from "./a.js"; export const x = y;', "d/assets/l.png": PNG,
  });
  const map = importMap(r.html);
  assert.deepEqual(Object.keys(map).sort(), ["~/d/assets/a.js", "~/d/assets/b.js"]);
  assert.match(decode(map["~/d/assets/a.js"]), /import\("~\/d\/assets\/b\.js"\); const logo = "data:image\/png/);
  assert.match(decode(map["~/d/assets/b.js"]), /from "~\/d\/assets\/a\.js"/);
  assert.match(r.html, /src="data:text\/javascript,import %22~%2Fd%2Fassets%2Fa\.js%22"/);
  assert.match(r.html, /import \{ x \} from "~\/d\/assets\/b\.js"/);
  assert.ok(r.html.indexOf("importmap") < r.html.indexOf('type="module"'), "the map comes before the first module");
  assert.doesNotMatch(r.html, /modulepreload/);
});
test("Markdown with pictures, React with its files", async () => {
  const md = await made({ "a.md": "# Đi chơi\n\n![biển](anh/bien.png)", "bien.png": PNG });
  assert.match(md.html, /<img src="data:image\/png/);
  assert.equal(md.meta.name, "Đi chơi");
  assert.equal(md.meta.file, "a.md");
  assert.equal(sourceOf(md.html), null, "the text alone could not rebuild it");
  assert.ok(sourceOf((await build(pasted("md", "# x"))).html));
  const app = await made({ "s/App.jsx": 'import Card from "./parts/Card.js";\nimport logo from "./logo.png";\nimport data from "./d.json";\nimport "./a.css";\nexport default () => <Card a={logo} b={data}><img src="/logo.png"/></Card>;', "s/parts/Card.jsx": "export default (p) => <p>{p.children}</p>", "s/logo.png": PNG, "s/d.json": "[1]", "s/a.css": "p{background:url(logo.png)}" });
  const map = importMap(app.html), code = decode(map["~/s/App.jsx"]);
  assert.match(code, /from "~\/s\/parts\/Card\.jsx"/);
  assert.match(code, /from "~\/s\/logo\.png"/);
  assert.match(code, /src: "data:image\/png/);
  assert.match(decode(map["~/s/d.json"]), /export default \[1\]/);
  assert.match(app.html, /p\{background:url\(data:image\/png/);
});

test("pages that link to each other travel as one", async () => {
  const all = ["index.html", "ve.html", "sp/index.html", "sp/ao.html"];
  assert.deepEqual(linksTo("<a href=ve.html#doi>x</a><a href='sp/'>y</a><a href=\"https://a.b/ve.html\">z</a><a href=#x>", "index.html", all), ["ve.html", "sp/index.html"]);
  assert.deepEqual(linksTo('<form action="../index.html"></form><script>window.location = "/ve.html"; if (location.href == "ao.html") {}</script>', "sp/index.html", all), ["index.html", "ve.html"]);
  const o = { "z.zip/ve.html": '<title>Về</title><button onclick="location.href=\'index.html\'">', "z.zip/index.html": '<!doctype html><title>Nhà "A" &amp; B</title><a href="ve.html">x</a>', "z.zip/rieng.html": "x" };
  const { bundles } = await bundlesFrom(files(o));
  assert.deepEqual(names({ bundles }), ["html:z.zip/index.html+z.zip/ve.html", "html:z.zip/rieng.html"]);
  const r = await build(bundles[0]), doc = new JSDOM(r.html).window.document, frame = doc.querySelector("iframe");
  assert.equal(r.meta.name, 'Nhà "A" & B');
  assert.equal(frame.dataset.start, "index.html");
  assert.match(frame.getAttribute("srcdoc"), /^<!doctype html><script>[\s\S]*<title>Nhà "A" &amp; B<\/title><a href="ve\.html">x<\/a>$/);
  const rest = JSON.parse(doc.querySelector("#anyview-pages").textContent);
  assert.deepEqual(Object.keys(rest), ["ve.html"]);
  assert.match(rest["ve.html"], /onclick="anyviewGo\('index\.html'\)"/);
  for (const html of [r.html, rest["ve.html"], frame.getAttribute("srcdoc")]) for (const s of new JSDOM(html).window.document.querySelectorAll("script:not([type])")) new Function(s.textContent);
  assert.ok(site([{ path: "a.html", html: "x" }], "a.html"));
});

test("photos lose the place they were taken, not a pixel, and stay the right way up", () => {
  const tiff = (little) => {
    const b = Buffer.alloc(8 + 2 + 24 + 4), u16 = (v, at) => (little ? b.writeUInt16LE(v, at) : b.writeUInt16BE(v, at)), u32 = (v, at) => (little ? b.writeUInt32LE(v, at) : b.writeUInt32BE(v, at));
    b.write(little ? "II" : "MM"); u16(42, 2); u32(8, 4); u16(2, 8);
    u16(0x112, 10); u16(3, 12); u32(1, 14); u16(6, 18); // rotated
    u16(0x8825, 22); u16(4, 24); u32(1, 26); u32(0xdeadbeef, 30); // where the GPS block is
    return b;
  };
  const block = (kind, body) => { const h = Buffer.from([0xff, kind, 0, 0]); h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
  const jfif = block(0xe0, Buffer.from("JFIF\0")), scan = Buffer.concat([block(0xda, Buffer.from([1, 2])), Buffer.from([9, 0xff, 0, 8, 0xff, 0xd9])]);
  for (const little of [true, false]) {
    const exif = block(0xe1, Buffer.concat([Buffer.from("Exif\0\0"), tiff(little)]));
    const out = Buffer.from(withoutExif(Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, exif, block(0xe1, Buffer.from("http://ns.adobe.com/xap/1.0/\0<gps/>")), scan])));
    assert.ok(!out.includes(Buffer.from([0x88, 0x25])) && !out.includes(Buffer.from([0x25, 0x88])) && !out.includes("gps"));
    assert.ok(out.includes(jfif) && out.subarray(-scan.length).equals(scan));
    const again = out.subarray(2 + jfif.length, -scan.length);
    assert.equal(again.readUInt16BE(2) + 2, again.length, "a block of the length it says");
    assert.ok(Buffer.from(withoutExif(out)).equals(out), "still readable as a rotated photo");
  }
  const plain = Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, scan]);
  assert.ok(Buffer.from(withoutExif(plain)).equals(plain));
  assert.equal(withoutExif(PNG), PNG);
  for (let n = 0; n < 60; n++) withoutExif(Buffer.concat([Buffer.from([0xff, 0xd8]), block(0xe1, Buffer.concat([Buffer.from("Exif\0\0"), tiff(true)])), scan]).subarray(0, n)); // cut short anywhere
});
