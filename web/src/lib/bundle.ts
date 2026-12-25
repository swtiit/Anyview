// Turning whatever was dropped (files, folders, a .zip) into single-file pages, because one link serves exactly one file:
// other formats are converted, and the images, CSS, JS and fonts that came along are written in as data: URLs.
import { gallery, KIND_NAME, kindOf, linksTo, localImports, moduleRefs, Refusal, renameRefs, site, toPage, withoutSource, type Kind, type Local } from "./convert";
import { decodeHtml, findMissing, MAX_BYTES, prepare, type Prepared } from "./html";
import { canShrink, shrink, withoutExif } from "./images";
import { many, tr } from "./i18n";

export type Entry = { path: string; file: File };
// One future link. `pages` is the file it is made from; or several that link to each other, the first page first; or the pictures of a gallery.
export type Bundle = { kind: Kind; name: string; pages: Entry[]; assets: Entry[] };

const JUNK = /(^|\/)(__MACOSX|node_modules|\.[^/]+)(\/|$)|(^|\/)(Thumbs\.db|desktop\.ini)$/i;
const MIME: Record<string, string> = {
  css: "text/css", js: "text/javascript", mjs: "text/javascript", json: "application/json", geojson: "application/json", svg: "image/svg+xml",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon", bmp: "image/bmp",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4",
  mp4: "video/mp4", webm: "video/webm", html: "text/html", htm: "text/html", txt: "text/plain", csv: "text/csv", tsv: "text/tab-separated-values",
  vtt: "text/vtt", xml: "application/xml", pdf: "application/pdf", glb: "model/gltf-binary", wasm: "application/wasm",
};
const CODE = /^(css|m?js|html?|md|[jt]sx?)$/;
const ext = (p: string) => p.split(".").pop()!.toLowerCase();
const fileName = (p: string) => p.split("/").pop()!;
const dirOf = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);
const loose = (e: Entry) => !e.path.includes("/"); // picked on its own rather than inside a folder or .zip
const mimeOf = (e: Entry) => (e.file.type.startsWith("image/") ? e.file.type : MIME[ext(e.path)] || e.file.type || "application/octet-stream");
const textOf = async (e: Entry) => decodeHtml(await e.file.arrayBuffer()).html;
const MAX_UNZIPPED = 60 * 1024 * 1024, MAX_FILES = 2000;
const TOO_MANY = tr(`Thư mục có hơn ${MAX_FILES} file. Chỉ chọn thư mục chứa trang đã hoàn chỉnh, thường tên là dist hoặc build.`, `This folder has more than ${MAX_FILES} files. Choose only the folder with the finished page, usually called dist or build.`);

/* ---------- collecting ---------- */
// Must be called synchronously inside the drop event: the browser empties dataTransfer right after it.
export function entriesFromDrop(dt: DataTransfer): Promise<Entry[]> {
  const roots = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e);
  if (!roots.length) return Promise.resolve([...dt.files].map((file) => ({ path: file.name, file })));
  const out: Entry[] = [];
  const walk = async (e: FileSystemEntry): Promise<void> => {
    const path = e.fullPath.replace(/^\//, "");
    if (JUNK.test(path)) return;
    if (out.length > MAX_FILES) throw new Refusal(TOO_MANY);
    if (e.isFile) {
      out.push({ path, file: await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)) });
      return;
    }
    const reader = (e as FileSystemDirectoryEntry).createReader();
    for (;;) { // readEntries hands out at most 100 at a time
      const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!batch.length) break;
      for (const c of batch) await walk(c);
    }
  };
  return Promise.all(roots.map(walk)).then(() => out);
}
export const entriesFromList = (list: FileList | File[]): Entry[] => [...list].map((file) => ({ path: file.webkitRelativePath || file.name, file }));

// Text without a file. Its name is made up from what it starts with, for pages that have no title of their own.
export function pasted(kind: Kind, text: string, name = ""): Bundle {
  if (!name) {
    const start = kind === "react" ? /\bexport\s+default\s+(?:async\s+)?(?:function\s+|class\s+)?([A-Z]\w*)/.exec(text)?.[1]
      : kind === "md" || kind === "text" ? text.split("\n").map((l) => l.replace(/^[\s#>*+-]+|[*_`~]/g, "").trim()).find(Boolean)
      : kind === "html" ? new DOMParser().parseFromString(text, "text/html").querySelector("h1")?.textContent : null;
    const ending = { html: "html", md: "md", react: "jsx", table: /^[^\n]*\t/.test(text) ? "tsv" : "csv", json: "json", image: "svg", code: "txt", text: "txt" }[kind];
    name = `${(start ?? "").replace(/[\s/\\]+/g, " ").trim().slice(0, 60).trim() || tr("Trang dán", "Pasted page")}.${ending}`;
  }
  return { kind, name, pages: [{ path: name, file: new File([text], name) }], assets: [] };
}

async function unzip(zip: File): Promise<Entry[]> {
  const { unzip } = await import("fflate");
  const data = new Uint8Array(await zip.arrayBuffer());
  let total = 0;
  const files = await new Promise<Record<string, Uint8Array>>((ok, no) =>
    unzip(data, { filter: (f) => !f.name.endsWith("/") && !JUNK.test(f.name) && (total += f.originalSize) <= MAX_UNZIPPED }, (e, r) => (e ? no(e) : ok(r))));
  if (total > MAX_UNZIPPED) throw new Refusal(tr("File .zip giải nén ra quá lớn (hơn 60 MB).", "The .zip unpacks to too much data (over 60 MB)."));
  return Object.entries(files).map(([path, bytes]) => ({ path: `${zip.name}/${path}`, file: new File([bytes as BlobPart], fileName(path), { type: MIME[ext(path)] }) }));
}

/* ---------- which of the files are pages ---------- */
const PROJECT = tr("Đây là mã nguồn của một dự án, trình duyệt chưa mở thẳng được. Chạy “npm run build” rồi thả thư mục dist (hoặc build, out) vào đây, hoặc nhờ AI gộp thành một file .html.", "This is a project's source code, which a browser can't open as is. Run “npm run build” and drop the dist folder (or build, out) here, or ask an AI to put it all in one .html file.");
const needsBuild = (html: string) => /<script\b[^>]*\bsrc\s*=\s*["']?[^"'\s>]+\.(tsx?|jsx|vue|svelte)\b/i.test(html) && !/text\/babel/i.test(html);

// Throws a Refusal with a message for the person when there is nothing to make a page from.
export async function bundlesFrom(entries: Entry[]): Promise<{ bundles: Bundle[]; skipped: string[] }> {
  let all: Entry[] = [];
  for (const e of entries) {
    if (JUNK.test(e.path)) continue;
    if (!/\.zip$/i.test(e.path)) { all.push(e); continue; }
    try { all.push(...(await unzip(e.file))); }
    catch (x) { throw x instanceof Refusal ? x : new Refusal(tr(`Không giải nén được ${e.file.name}. File có thể bị hỏng hoặc có mật khẩu.`, `Couldn't unpack ${e.file.name}. The file may be damaged or password protected.`)); }
  }
  if (all.length > MAX_FILES) throw new Refusal(TOO_MANY);
  // A whole project: what its build step made is the site, the rest is source code.
  for (const { path } of all.filter((e) => fileName(e.path) === "package.json" && !loose(e))) {
    const root = dirOf(path), built = all.filter((e) => e.path.startsWith(root) && /^(dist|build|out)\//.test(e.path.slice(root.length)));
    if (built.some((e) => kindOf(e.path) === "html")) { const keep = new Set(built); all = all.filter((e) => keep.has(e) || !e.path.startsWith(root)); }
    else if (all.some((e) => /\.([jt]sx|vue|svelte)$/i.test(e.path)) && !all.some((e) => kindOf(e.path) === "html")) throw new Refusal(PROJECT);
  }

  const of = (kind: Kind) => all.filter((e) => kindOf(e.path) === kind);
  const html = of("html"), react = await starting(of("react"), all), md = of("md");
  const main = html.length ? [...react.filter(loose), ...md.filter(loose)] : react.length ? [...react, ...md.filter(loose)] : md;
  const single = (e: Entry, assets: Entry[]): Bundle => ({ kind: kindOf(e.path)!, name: fileName(e.path), pages: [e], assets });

  if (html.length || main.length) {
    const tables = of("table").filter(loose), pages = new Set([...html, ...main, ...tables]), assets = all.filter((e) => !pages.has(e));
    const text = assets.some(loose) ? (await Promise.all(all.filter((e) => CODE.test(ext(e.path))).map(textOf))).join("\n") : "";
    const named = (e: Entry) => [e.path, encodeURIComponent(e.path), encodeURI(e.path), e.path.replace(/\.[jt]sx?$/, "")].some((n) => text.includes(n));
    return {
      bundles: [
        ...(await together(html)).map((set): Bundle => ({ kind: "html", name: fileName(set[0].path), pages: set, assets })),
        ...main.map((e) => single(e, assets)), ...tables.map((e) => single(e, [])),
      ],
      skipped: assets.filter((e) => loose(e) && !named(e)).map((e) => e.path),
    };
  }
  // No page among them: every file is shown for what it is, and pictures share one.
  const pics = of("image"), rest = all.filter((e) => !pics.includes(e) && kindOf(e.path));
  const skipped = all.filter((e) => !kindOf(e.path)).map((e) => fileName(e.path));
  if (!pics.length && !rest.length) throw new Refusal(tr(`Chưa mở được ${skipped.length === 1 ? skipped[0] : "loại file này"}. Nhận ${Object.values(KIND_NAME).join(", ")} và .zip.`, `Can't open ${skipped.length === 1 ? skipped[0] : tr("loại file này", "this type of file")}. Anyview takes ${Object.values(KIND_NAME).join(", ")} and .zip.`));
  const folder = pics.length && dirOf(pics[0].path).split("/").at(-2);
  return {
    bundles: [
      ...(pics.length ? [{ kind: "image" as const, name: pics.length === 1 ? fileName(pics[0].path) : folder ? folder.replace(/\.zip$/i, "") : tr(`${pics.length} ảnh`, `${pics.length} ${many(pics.length, "image", "images")}`), pages: pics.sort((a, b) => a.path.localeCompare(b.path, "vi", { numeric: true })), assets: [] }] : []),
      ...rest.map((e) => single(e, [])),
    ],
    skipped,
  };
}
// React files that no other file imports. A folder usually has one that matters and a few leftovers.
async function starting(react: Entry[], all: Entry[]) {
  if (react.length < 2) return react;
  const imported = new Set<Entry | undefined>();
  for (const e of all.filter((e) => /^m?[jt]sx?$/.test(ext(e.path)))) for (const ref of localImports(await textOf(e))) imported.add(find(ref, dirOf(e.path), all, MODULE));
  const free = react.filter((e) => !imported.has(e)), inside = free.filter((e) => !loose(e));
  const best = inside.find((e) => /(^|\/)(main|index|app|page)\.[jt]sx$/i.test(e.path)) ?? inside[0];
  return free.length ? [...free.filter(loose), ...(best ? [best] : [])] : [react[0]];
}
// Pages that link to each other share one link; apart, those links would lead nowhere.
async function together(html: Entry[]): Promise<Entry[][]> {
  if (html.length < 2) return html.map((e) => [e]);
  const paths = html.map((e) => e.path), at = new Map(html.map((e) => [e.path, e])), group = new Map(html.map((e) => [e, [e]])), linked = new Set<Entry>();
  for (const e of html) for (const to of linksTo(await textOf(e), e.path, paths).map((p) => at.get(p)!)) {
    linked.add(to);
    const a = group.get(e)!, b = group.get(to)!;
    if (a !== b) { a.push(...b); for (const x of b) group.set(x, a); }
  }
  const depth = (e: Entry) => e.path.split("/").length;
  const rank = (e: Entry) => depth(e) * 4 + (/(^|\/)index\.html?$/i.test(e.path) ? 0 : linked.has(e) ? 2 : 1);
  return [...new Set(group.values())].map((set) => { const first = set.reduce((a, b) => (rank(b) < rank(a) ? b : a)); return [first, ...set.filter((e) => e !== first)]; });
}

/* ---------- finding a file by the way a page refers to it ---------- */
const MODULE = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".json", "/index.tsx", "/index.ts", "/index.jsx", "/index.js"];
function join(dir: string, rel: string) {
  const out: string[] = [];
  for (const s of (dir + rel).split("/")) { if (s === "..") out.pop(); else if (s && s !== ".") out.push(s); }
  return out.join("/");
}
// "/x" starts at the site's root, which can be any folder above the page.
const above = (dir: string): string[] => (dir ? [dir, ...above(dirOf(dir.slice(0, -1)))] : [""]);
const unescapeUrl = (u: string) => { try { return decodeURIComponent(u); } catch { return u; } };

// Where it says first; then the same file name anywhere, as long as only one file has it (picked files carry no folders).
function find(ref: string, dir: string, assets: Entry[], endings = [""]) {
  const path = unescapeUrl(ref), places = path.startsWith("/") ? above(dir).map((d) => join(d, path)) : [join(dir, path)];
  const names = places.flatMap((p) => [...endings.map((e) => p + e), ...(endings.length > 1 && /\.jsx?$/.test(p) ? [".ts", ".tsx", ".jsx"].map((e) => p.replace(/\.jsx?$/, e)) : [])]);
  for (const n of names) { const hit = assets.find((a) => a.path === n); if (hit) return hit; }
  for (const n of names) { const same = assets.filter((a) => fileName(a.path) === fileName(n)); if (same.length === 1) return same[0]; }
}

/* ---------- writing them in ---------- */
const dataUrl = (mime: string, blob: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(`data:${mime};base64,${String(r.result).split(",")[1] ?? ""}`);
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});
const picture = async (e: Entry) => dataUrl(mimeOf(e), mimeOf(e) === "image/jpeg" ? new Blob([withoutExif(new Uint8Array(await e.file.arrayBuffer())) as BlobPart]) : e.file);

const outside = /^([a-z][a-z0-9+.-]*:|\/\/|#)/i;
const cssRefs = (css: string) => [
  ...[...css.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi)].map((m) => m[2]),
  ...[...css.matchAll(/@import\s+(["'])([^"']+)\1/gi)].map((m) => m[2]),
].map((u) => u.trim().split(/[?#]/)[0]).filter((u) => u && !outside.test(u));
// Paths inside scripts, like img.src = "img/a.png" or fetch("data.json"): a quoted string that is nothing but a file's path.
const QUOTED = new RegExp(`(["'\`])([^"'\`\\s<>]{1,300}\\.(?:${Object.keys(MIME).filter((e) => !CODE.test(e)).join("|")}))(?:[?#][^"'\`\\s]*)?\\1`, "gi");
const quotedRefs = (text: string) => [...text.matchAll(QUOTED)].map((m) => m[2]).filter((u) => !outside.test(u));

const quoteRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// A file name can also be plain wording: alt="a.png", { name: "report.csv" }. Those stay, and so do JS imports.
const WORDING = /(?:\b(?:alt|title|name|label|caption|download|id|class|className|content|file_?name)["']?\s*[:=]|(?:^|[^@\w])(?:from|import)\s*\(?)\s*["'`]?$/i;
// Only where the path stands as a whole value: "x", 'x', (x), =x, or an item of a srcset. Never in running text.
function swap(text: string, ref: string, url: string) {
  const r = quoteRe(ref);
  return text
    .replace(new RegExp(`(["'\`(=]\\s*)${r}(?:[?#][^"'\`)\\s>]*)?(?=\\s*["'\`)>]|\\s+[\\d.]+[wx]\\b)`, "g"), (all, pre: string, at: number) => (WORDING.test(text.slice(Math.max(0, at - 24), at + pre.length)) ? all : pre + url))
    .replace(new RegExp(`(,\\s+)${r}(?=\\s+[\\d.]+[wx]\\b)`, "g"), (_, pre) => pre + url);
}
// The long data: URLs go in at the very end, so the text being searched stays short.
async function fill(text: string, refs: Iterable<string>, urlOf: (ref: string) => Promise<string | null>) {
  const urls: string[] = [];
  for (const ref of new Set(refs)) {
    const url = await urlOf(ref), next = url === null ? text : swap(text, ref, `\0${urls.length}\0`);
    if (next !== text) { text = next; urls.push(url!); }
  }
  return text.replace(/\0(\d+)\0/g, (_, i) => urls[i]);
}

function inliner(assets: Entry[]) {
  const used = new Set<Entry>(), done = new Map<Entry, Promise<string>>(), modules: Record<string, string> = {};
  const near = (from: string, seen: Entry[]) => async (ref: string) => { const hit = find(ref, dirOf(from), assets); return hit && !seen.includes(hit) ? encode(hit, [...seen, hit]) : null; };
  const css = async (e: Entry, seen: Entry[]) => { const text = await textOf(e); return fill(text, cssRefs(text), near(e.path, seen)); };
  // Scripts that import their neighbours: each neighbour becomes an entry in the page's import map, under its own path.
  const linked = async (code: string, from: string) => {
    const names = new Map<string, string>();
    let refs: Awaited<ReturnType<typeof moduleRefs>>;
    try { refs = await moduleRefs(code); } catch { return code; } // not something the lexer reads: leave it be
    for (const { spec } of refs) {
      const hit = /^\.{0,2}\//.test(spec) && !names.has(spec) && find(spec.split(/[?#]/)[0], dirOf(from), assets);
      if (hit && /^m?js$/.test(ext(hit.path))) names.set(spec, await module(hit));
    }
    return names.size ? renameRefs(code, refs, names) : code;
  };
  const script = async (e: Entry) => { const text = await textOf(e); return linked(await fill(text, quotedRefs(text), near(e.path, [e])), e.path); };
  const module = async (e: Entry) => {
    const key = `~/${e.path}`;
    if (key in modules) return key;
    modules[key] = ""; // two files importing each other must not loop
    used.add(e);
    modules[key] = await dataUrl("text/javascript", new Blob([await script(e)]));
    return key;
  };
  const encode = (e: Entry, seen: Entry[]): Promise<string> => {
    if (!done.has(e)) done.set(e, (async () => {
      used.add(e);
      const mime = mimeOf(e);
      if (mime === "text/css") return dataUrl(mime, new Blob([await css(e, seen)]));
      if (mime === "text/javascript") return dataUrl(mime, new Blob([await script(e)]));
      return picture(e);
    })());
    return done.get(e)!;
  };

  const local: Local = async (ref, from) => {
    const hit = find(ref.split("?")[0], dirOf(from), assets, MODULE);
    if (!hit) return null;
    used.add(hit);
    const kind = ext(hit.path);
    if (/^(scss|sass|less|vue|svelte)$/.test(kind)) throw new Refusal(tr(`${fileName(from)} dùng ${fileName(hit.path)}, loại file trình duyệt không đọc được. ${PROJECT}`, `${fileName(from)} uses ${fileName(hit.path)}, a type of file browsers can't read. ${PROJECT}`));
    if (kind === "css") return { path: hit.path, css: await css(hit, [hit]) };
    if (kind === "json") return { path: hit.path, code: `export default ${await textOf(hit)}` };
    if (/^m?[jt]sx?$/.test(kind)) return { path: hit.path, code: await strings(await textOf(hit), hit.path) };
    return { path: hit.path, url: await encode(hit, [hit]) };
  };
  const strings = (code: string, path: string) => fill(code, quotedRefs(code), near(path, []));

  const html = async (text: string, path: string) => {
    if (needsBuild(text)) throw new Refusal(PROJECT);
    if (!assets.length) return text;
    text = text.replace(/\r\n?/g, "\n").replace(/<link\b[^>]*\brel\s*=\s*["']?modulepreload\b[^>]*>/gi, "")
      .replace(/<(?:script|link)\b(?![^>]*=\s*["']?(?:https?:)?\/\/)[^>]*>/gi, (tag) => tag.replace(/\sintegrity\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, "")); // the checksum of a file that is about to change
    const doc = new DOMParser().parseFromString(text, "text/html");
    let scripts = false;
    const asModule = new Set([...doc.querySelectorAll("script[type=module][src]")].map((s) => s.getAttribute("src")!.split(/[?#]/)[0]));
    for (const s of doc.querySelectorAll("script[type=module]:not([src])")) { const code = s.textContent!, next = await linked(code, path); if (next !== code) { text = text.replace(code, () => next); scripts = true; } }
    text = await fill(text, [...findMissing(text), ...quotedRefs(text)], async (ref) => {
      const hit = find(ref, dirOf(path), assets);
      if (!hit) return null;
      scripts ||= /^m?js$/.test(ext(hit.path));
      // By name rather than by content: its neighbours may import it back, and it must not run twice.
      return asModule.has(ref) && /^m?js$/.test(ext(hit.path)) ? `data:text/javascript,import ${encodeURIComponent(JSON.stringify(await module(hit)))}` : encode(hit, [hit]);
    });
    if (!scripts || !Object.keys(modules).length) return text;
    const old = /<script\b[^>]*\btype\s*=\s*["']?importmap\b[^>]*>([\s\S]*?)<\/script>/i.exec(text);
    let map: { imports?: Record<string, string> } = {};
    try { map = JSON.parse(old?.[1] ?? "{}"); } catch { /* a broken map does nothing anyway */ }
    const tag = `<script type="importmap">${JSON.stringify({ ...map, imports: { ...map.imports, ...modules } })}</script>`;
    if (old) return text.replace(old[0], () => tag);
    return /<head[^>]*>/i.test(text) ? text.replace(/<head[^>]*>/i, (m) => m + tag) : text.replace(/^(\s*<!doctype[^>]*>)?/i, (m) => m + tag);
  };
  return { html, local, strings, used };
}

/* ---------- one page out of a bundle ---------- */
export type Built = Prepared & { inlined: number; shrunk: number };

async function attempt(b: Bundle): Promise<Omit<Built, "shrunk">> {
  if (b.kind === "image") {
    const pics = [];
    for (const e of b.pages) pics.push({ name: e.path, url: await picture(e) });
    return { ...prepare(gallery(b.name.replace(/\.[a-z0-9]{3,4}$/i, ""), pics), b.name), inlined: 0 };
  }
  const work = inliner(b.assets), dec = decodeHtml(await b.pages[0].file.arrayBuffer()), path = b.pages[0].path;
  if (b.kind === "html") {
    const pages = [{ path, html: await work.html(dec.html, path) }];
    for (const e of b.pages.slice(1)) pages.push({ path: e.path, html: await work.html(await textOf(e), e.path) });
    const root = pages.map((p) => dirOf(p.path)).reduce((a, d) => above(a).find((x) => d.startsWith(x))!), made = prepare(
      pages.length > 1 ? site(pages.map((p) => ({ ...p, path: p.path.slice(root.length) })), path.slice(root.length)) : pages[0].html, b.name, dec.charset, dec.note);
    if (pages.length > 1) made.meta.missing = [...new Set(pages.flatMap((p) => findMissing(p.html)))];
    return { ...made, inlined: work.used.size };
  }
  const whole = await toPage(b.kind, path, b.kind === "react" ? await work.strings(dec.html, path) : dec.html, work.local);
  // With other files written in, the text alone could no longer rebuild the page, so it isn't kept for editing.
  const bare = withoutSource(whole), html = b.kind === "md" ? await work.html(bare, path) : bare;
  return { ...prepare(work.used.size ? html : whole, b.name, dec.charset, dec.note), inlined: work.used.size };
}

// Too heavy because of its pictures? They are made smaller, one step at a time, until the page fits.
export async function build(b: Bundle): Promise<Built> {
  let made = await attempt(b), shrunk = 0;
  const all = b.kind === "image" ? b.pages : b.assets;
  for (const [side, quality] of [[2560, 0.82], [1600, 0.75], [1080, 0.6]]) {
    if (made.bytes <= MAX_BYTES || !all.some((e) => canShrink(mimeOf(e)))) break;
    const files: Entry[] = [];
    shrunk = 0;
    for (const e of all) {
      const file = canShrink(mimeOf(e)) ? await shrink(e.file, side, quality).catch(() => e.file) : e.file;
      if (file !== e.file) shrunk++;
      files.push(file === e.file ? e : { path: e.path, file: new File([file], e.file.name, { type: file.type }) });
    }
    made = await attempt(b.kind === "image" ? { ...b, pages: files } : { ...b, assets: files });
  }
  return { ...made, shrunk };
}
