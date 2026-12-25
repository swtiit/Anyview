// Turning things that aren't HTML (Markdown, React, tables, JSON, code, pictures) into one HTML page, in the browser.
// Tests load this file straight into Node, so a relative import here needs its full file name.
import { prelude, preludeOffset } from "../../../shared/prelude.js";
import { lang, tr } from "./i18n";

// An error whose message is written for the person, not for the console.
export class Refusal extends Error {}

export type Kind = "html" | "md" | "react" | "table" | "json" | "image" | "code" | "text";
export const KIND_NAME: Record<Kind, string> = {
  html: "HTML", md: "Markdown", react: "React (JSX)", table: tr("Bảng CSV", "CSV table"), json: "JSON", image: tr("Ảnh", "Image"), code: tr("Mã nguồn", "Source code"), text: tr("Văn bản", "Text"),
};
const EXT: Record<Kind, string> = {
  html: "html htm", md: "md markdown mdown", react: "jsx tsx", table: "csv tsv", json: "json jsonl ndjson geojson",
  image: "png jpg jpeg gif webp avif bmp svg", text: "txt",
  code: "js mjs cjs ts css scss less py rb php java kt swift go rs c h cc cpp hpp cs sh bash zsh ps1 bat sql yml yaml toml ini conf xml log vue svelte dart lua r graphql proto diff patch",
};
const BY_EXT = new Map((Object.keys(EXT) as Kind[]).flatMap((k) => EXT[k].split(" ").map((e) => [e, k] as const)));
export const kindOf = (name: string): Kind | null => BY_EXT.get(/\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "") ?? null;
export const EXTENSIONS = [...BY_EXT.keys()].map((e) => `.${e}`);

// What a pasted text most likely is. AI chats hand out whole answers inside one ``` fence; that is taken off first.
export function sniff(raw: string): { kind: Kind; text: string } {
  const fence = /^\s*(`{3,}|~{3,})[ \t]*([\w+-]*)[^\n]*\n([\s\S]*?)\n?\1\s*$/.exec(raw);
  const text = fence && !fence[3].includes(`\n${fence[1]}`) ? fence[3] : raw;
  const named = fence && text !== raw ? BY_EXT.get(fence[2].toLowerCase()) ?? { markdown: "md", javascript: "code", typescript: "code", python: "code" }[fence[2].toLowerCase()] : undefined;
  if (named && named !== "code" && named !== "image") return { kind: named as Kind, text };
  const t = text.trim();
  if (/^<(!doctype|html|head|body|\?xml|!--)/i.test(t)) return { kind: "html", text };
  if (/^\s*(import\s[^;]*?from\s*["']|["']use client["'])/m.test(t) && /<[A-Za-z>]/.test(t) || (/\bexport\s+default\b/.test(t) && /(return\s*\(?\s*|=>\s*\(?\s*)<[A-Za-z>]/.test(t))) return { kind: "react", text };
  if (/^[[{]/.test(t)) { try { JSON.parse(t); return { kind: "json", text }; } catch { /* not JSON after all */ } }
  if (named) return { kind: named as Kind, text };
  const lines = t.split("\n"), columns = (sep: string) => { const n = lines[0].split(sep).length; return lines.every((l) => l.split(sep).length === n) ? n : 1; };
  if ((lines.length > 1 && columns("\t") > 1) || (lines.length > 2 && Math.max(columns(","), columns(";")) > 2)) return { kind: "table", text }; // copied out of Excel or Sheets
  if (/^<[a-z][^>]*>/i.test(t) || (/<\/(div|p|section|main|table|ul|h[1-6]|style|script|span|a)>/i.test(t) && !/^(#{1,6} |[-*] |\d+\. |```)/m.test(t))) return { kind: "html", text };
  return { kind: "md", text };
}

/* ---------- the page around the content ---------- */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const base = (name: string) => name.split("/").pop()!.replace(/\.[^.]+$/, "") || name;

const CSS = `:root{color-scheme:light dark;--bg:#fff;--ink:#171717;--dim:#636363;--line:#e2e2e2;--soft:#f5f5f5;--accent:#1f4fd1}
@media(prefers-color-scheme:dark){:root{--bg:#0a0a0a;--ink:#ededed;--dim:#a1a1a1;--line:#2a2a2a;--soft:#161616;--accent:#86a8ff}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
code,pre,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}`;
const DOC = `main{max-width:46rem;margin:0 auto;padding:2.5rem 1.25rem 5rem;overflow-wrap:break-word}
h1,h2,h3,h4,h5,h6{line-height:1.3;margin:1.9em 0 .6em;text-wrap:balance}h1{font-size:1.9rem}h2{font-size:1.4rem}h3{font-size:1.15rem}h4,h5,h6{font-size:1rem}main>:first-child{margin-top:0}
p,ul,ol,dl,blockquote,pre,.scroll,details{margin:0 0 1.1em}li>ul,li>ol{margin-bottom:0}a{color:var(--accent);text-underline-offset:3px}
code{background:var(--soft);padding:.15em .35em;border-radius:4px;font-size:.875em}pre{background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:1rem;overflow-x:auto;font-size:.875rem;line-height:1.6}pre code{background:none;padding:0;font-size:1em}
blockquote{margin-left:0;padding-left:1rem;border-left:3px solid var(--line);color:var(--dim)}.scroll{overflow-x:auto}table{border-collapse:collapse}th,td{border:1px solid var(--line);padding:.45rem .7rem;text-align:left;vertical-align:top}th{background:var(--soft)}
img,video,svg{max-width:100%;height:auto}hr{border:0;border-top:1px solid var(--line);margin:2.5em 0}li:has(>input[type=checkbox]){list-style:none;margin-left:-1.4em}pre.mermaid{background:none;border:0;text-align:center}
@media print{main{max-width:none;padding:0}}`;
// The bar over tables, JSON and code: what this is, how much of it, and the original file.
const BAR = `html,body{height:100%}body{display:grid;grid-template-rows:auto 1fr;font-size:14px;line-height:1.5}header{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .75rem;padding:.6rem 1rem;border-bottom:1px solid var(--line);background:var(--soft)}
h1{font-size:1rem;margin:0;overflow-wrap:anywhere}header span{color:var(--dim);margin-right:auto}input,button{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:.3rem .65rem;min-height:2.25rem}input{min-width:0;width:15rem}button{cursor:pointer}button:hover{border-color:var(--dim)}
:focus-visible{outline:2px solid var(--accent);outline-offset:1px}#v{overflow:auto;min-height:0}`;

const page = (title: string, css: string, body: string, head = "") =>
  `<!doctype html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n${head}<style>\n${css}\n</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

// The original text travels inside the page: the page's own script reads it, the visitor can download it, and "Sửa mã" edits it.
const source = (kind: Kind, name: string, text: string) =>
  `<script type="application/json" id="anyview-source" data-kind="${kind}" data-name="${esc(name.split("/").pop()!)}">${JSON.stringify(text).replace(/</g, "\\u003c")}</script>`;
const SOURCE = /<script type="application\/json" id="anyview-source" data-kind="(\w+)" data-name="([^"]*)">([^<]*)<\/script>/;
export function sourceOf(html: string): { kind: Kind; name: string; text: string } | null {
  const m = SOURCE.exec(html);
  if (!m || !(m[1] in EXT)) return null;
  try { return { kind: m[1] as Kind, name: m[2].replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))), text: JSON.parse(m[3]) }; } catch { return null; }
}
export const withoutSource = (html: string) => html.replace(SOURCE, "");

// Their few words follow the visitor's browser, not the uploader's: the link goes to anyone. The app's own previews set anyviewLang.
const SPEAK = 'const t=(vi,en)=>(window.anyviewLang?window.anyviewLang==="vi":navigator.languages.some((l)=>/^vi\\b/i.test(l)))?vi:en;';
const TOOLS = String.raw`${SPEAK}
const $=(s)=>document.querySelector(s),src=$("#anyview-source"),text=JSON.parse(src.textContent),nf=new Intl.NumberFormat(t("vi-VN","en-GB"));
const make=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
$("#dl").textContent=t("Tải file gốc","Download original");$("#dl").onclick=()=>{const a=make("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+text],{type:"text/plain;charset=utf-8"}));a.download=src.dataset.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1e4)};`;
const viewer = (kind: Kind, name: string, text: string, css: string, script: string, tools = "") =>
  page(name.split("/").pop()!, `${CSS}\n${BAR}\n${css}`,
    `<header><h1>${esc(name.split("/").pop()!)}</h1><span id="n"></span>${tools}<button id="dl" type="button">Tải file gốc</button></header>\n<div id="v" tabindex="0"></div>\n${source(kind, name, text)}\n<script>\n(()=>{\n${TOOLS}\n${script}\n})();\n</script>`);

/* ---------- Markdown ---------- */
async function markdown(name: string, text: string) {
  const { Marked } = await import("marked");
  let title = "", mermaid = false;
  const front = /^\ufeff?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const slugs = new Map<string, number>();
  const md = new Marked({
    gfm: true,
    renderer: {
      // GitHub's ids, so a table of contents written for GitHub works here too.
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens), plain = this.parser.parseInline(tokens, this.parser.textRenderer).replace(/<[^>]*>/g, "").replace(/&(#\d+|\w+);/g, (m, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[e as string] ?? m)).trim();
        if (depth === 1) title ||= plain;
        const slug = plain.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "").replace(/\s/g, "-"), n = slugs.get(slug) ?? 0;
        slugs.set(slug, n + 1);
        return `<h${depth} id="${esc(n ? `${slug}-${n}` : slug)}">${inner}</h${depth}>\n`;
      },
      code({ text: code, lang }) {
        if (lang?.trim().toLowerCase() !== "mermaid") return false;
        mermaid = true;
        return `<pre class="mermaid">${esc(code)}</pre>\n`;
      },
    },
  });
  const body = (await md.parse(front ? text.slice(front[0].length) : text)).replace(/<table>/g, '<div class="scroll"><table>').replace(/<\/table>/g, "</table></div>");
  title ||= /^title:\s*["']?(.+?)["']?\s*$/m.exec(front?.[1] ?? "")?.[1] ?? base(name);
  const draw = `<script type="module">\nimport mermaid from "https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.esm.min.mjs";\nmermaid.initialize({ startOnLoad: true, theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "default" });\n</script>`;
  return page(title, `${CSS}\n${DOC}`, `<main>\n${body}</main>\n${source("md", name, text)}${mermaid ? `\n${draw}` : ""}`);
}
const prose = (name: string, text: string) => page(base(name), `${CSS}\n${DOC}\nmain{white-space:pre-wrap}`, `<main>${esc(text)}</main>\n${source("text", name, text)}`);

/* ---------- React ---------- */
// React 18 and Recharts 2 rather than the newest: that is what AI-written components are made for.
const PINNED: Record<string, string> = {
  react: "https://esm.sh/react@18.3.1", "react/": "https://esm.sh/react@18.3.1/",
  "react-dom": "https://esm.sh/react-dom@18.3.1", "react-dom/": "https://esm.sh/react-dom@18.3.1/",
  recharts: "https://esm.sh/recharts@2.15.4?external=react,react-dom", "lucide-react": "https://esm.sh/lucide-react@0.577.0?external=react",
};
const packageOf = (spec: string) => spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
const b64 = (text: string) => { let s = ""; for (const x of new TextEncoder().encode(text)) s += String.fromCharCode(x); return btoa(s); };
const js = (code: string) => `data:text/javascript;base64,${b64(code)}`;

// Links have to keep working for years, so whatever version a package is at today gets written into the page.
async function pin(spec: string, get: typeof fetch): Promise<string> {
  const pkg = packageOf(spec), rest = spec.slice(pkg.length), url = (v: string) => `https://esm.sh/${v}${rest}?external=react,react-dom`;
  let res: Response;
  try { res = await get(`https://esm.sh/${pkg}?external=react,react-dom`); } catch { return url(pkg); } // offline: whatever is newest when opened
  if (!res.ok) throw new Refusal(tr(`Không tìm thấy thư viện “${pkg}” mà file này dùng.`, `Couldn't find the library “${pkg}” this file uses.`));
  return url(/^\/\* esm\.sh - (\S+?@[^\s/]+)/.exec(await res.text())?.[1] ?? pkg);
}

// Where a script names another file or package. A real lexer, so code samples inside strings and comments stay untouched.
export async function moduleRefs(code: string) {
  const { parse } = await import("es-module-lexer/minimal/js");
  return parse(code)[0].flatMap((i) => (i.n === undefined ? [] : [{ spec: i.n, from: i.d > -1 ? i.s : i.s - 1, to: i.d > -1 ? i.e : i.e + 1 }]));
}
export function renameRefs(code: string, refs: Awaited<ReturnType<typeof moduleRefs>>, names: Map<string, string>) {
  let out = "", at = 0;
  for (const r of refs) if (names.has(r.spec)) { out += code.slice(at, r.from) + JSON.stringify(names.get(r.spec)); at = r.to; }
  return out + code.slice(at);
}
// Good enough to tell which of several files is the starting one; the page itself is built with the lexer above.
export const localImports = (code: string) =>
  [...code.matchAll(/^[ \t]*(?:import|export)\b[^"'`;]*?\bfrom\s*["'](\.[^"'\n]+)["']|\bimport\(?\s*["'](\.[^"'\n]+)["']/gm)].map((m) => m[1] ?? m[2]);

// `local` finds a file that was dropped along with this one: another module as text, anything else as a data: URL.
export type Local = (ref: string, from: string) => Promise<{ path: string; code?: string; css?: string; url?: string } | null>;
// Any class name stands for itself, so both `import "./a.css"` and `import css from "./a.module.css"` get what they expect.
const CSS_MODULE = "data:text/javascript,export default new Proxy({},{get:(_,k)=>String(k)})";
const TAILWIND = /["'`\s](?:[a-z-]+:)*(?:-?(?:p|m|w|h|gap|space|min|max|inset|top|left|right|bottom)(?:-?[xytrblwh])?-(?:\d|\[|full|auto|screen|px)|(?:text|bg|border|from|to|ring)-(?:xs|sm|base|lg|\d?xl|white|black|transparent|center|[a-z]+-\d{2,3}|\[)|(?:items|justify|self)-(?:start|center|end|between)|(?:grid|flex)-(?:cols|rows|col|row|wrap)|rounded(?:-(?:sm|md|lg|\d?xl|full))?|font-(?:medium|semibold|bold))[\w./[\]#%-]*(?=["'`\s])/;

async function react(name: string, text: string, local: Local, get: typeof fetch) {
  const { transform } = await import("sucrase");
  const file = (p: string) => p.split("/").pop()!;
  const imports: Record<string, string> = { ...PINNED }, styles: string[] = [], css: string[] = [], pins = new Map<string, Promise<void>>();
  let own = false, tailwind = false;

  const add = async (path: string, src: string, entry: boolean): Promise<string> => {
    const key = `~/${path}`;
    if (imports[key]) return key;
    imports[key] = "about:blank"; // two files importing each other must not loop
    let code: string;
    try { code = transform(src, { transforms: ["jsx", "typescript"], jsxRuntime: "automatic", production: true }).code; }
    catch (e) { throw new Refusal(tr("Không đọc được ", "Couldn't read ") + `${file(path)}: ${(e as Error).message.replace(/^Error transforming [^:]*: /, "")}`); }
    tailwind ||= TAILWIND.test(code);
    if (/\bReact\./.test(code) && !/\bimport\s+(\*\s+as\s+)?React\b/.test(code)) code = `import * as React from "react";\n${code}`;
    if (entry) {
      own = /\bcreateRoot\s*\(|\bReactDOM\.render\s*\(/.test(code);
      if (!own && !/\bexport\s+default\b|\bas\s+default\b/.test(code)) {
        const main = /\b(?:function|const|class)\s+(App)\b/.exec(code) ?? /\bexport\s+(?:function|const|class)\s+([A-Z]\w*)/.exec(code);
        if (!main) throw new Refusal(file(path) + tr(" không có “export default” nên không biết hiện thành phần nào.", " has no “export default”, so there is no telling which component to show."));
        code += `\nexport default ${main[1]};\n`;
      }
    }
    const refs = await moduleRefs(code), names = new Map<string, string>(); // import as written -> import as the page resolves it
    for (const spec of new Set(refs.map((r) => r.spec))) {
      if (/^(https?:|data:)/.test(spec)) continue;
      if (/^(@\/|~\/|#)/.test(spec)) throw new Refusal(tr(`${file(path)} dùng “${spec}”, file riêng của dự án mà nó được viết cho. Nhờ AI viết lại thành một file .html rồi tải lên.`, `${file(path)} uses “${spec}”, a file private to the project it was written for. Ask an AI to rewrite it as one .html file, then upload that.`));
      if (/^\.{0,2}\//.test(spec)) {
        const hit = await local(spec, path);
        if (!hit) throw new Refusal(tr(`${file(path)} gọi “${spec}” nhưng file đó chưa được chọn cùng.`, `${file(path)} asks for “${spec}”, but that file wasn't chosen with it.`));
        if (hit.css !== undefined) { css.push(hit.css); names.set(spec, CSS_MODULE); }
        else if (hit.code !== undefined) names.set(spec, await add(hit.path, hit.code, false));
        else { imports[`~/${hit.path}`] = js(`export default ${JSON.stringify(hit.url)}`); names.set(spec, `~/${hit.path}`); }
      } else if (/\.css$/.test(spec)) { styles.push(`https://esm.sh/${spec}`); names.set(spec, CSS_MODULE); }
      else if (!imports[spec] && !imports[`${packageOf(spec)}/`]) {
        if (!pins.has(spec)) pins.set(spec, pin(spec, get).then((u) => { imports[spec] = u; }));
        await pins.get(spec);
      }
    }
    imports[key] = js(renameRefs(code, refs, names));
    return key;
  };

  const app = await add(name, text, true);
  const head = `${tailwind ? '<script src="https://cdn.tailwindcss.com/3.4.17"></script>\n' : ""}${styles.map((u) => `<link rel="stylesheet" href="${esc(u)}">\n`).join("")}<script type="importmap">\n${JSON.stringify({ imports }, null, 1).replace(/</g, "\\u003c")}\n</script>\n`;
  // A library that fails to load would otherwise leave a blank page with the reason hidden in the console.
  const guard = String.raw`${SPEAK}
globalThis.process ??= { env: { NODE_ENV: "production" } };
const broke = (why) => setTimeout(() => {
  const root = document.getElementById("root");
  if (root.childElementCount) return;
  root.innerHTML = '<div style="max-width:36rem;margin:15vh auto;padding:0 1.25rem;font:16px/1.6 system-ui,sans-serif"><p style="font-weight:600;margin:0 0 .5rem"></p><pre style="white-space:pre-wrap;margin:0;font-size:13px"></pre></div>';
  root.querySelector("p").textContent = t("Trang này chưa chạy được","This page couldn't start");
  root.querySelector("pre").textContent = why;
}, 50);
addEventListener("error", (e) => broke(e.message || t("Không tải được một thư viện của trang. Kiểm tra mạng rồi tải lại.","One of the page's libraries couldn't be loaded. Check your connection and reload.")), true);
addEventListener("unhandledrejection", (e) => broke(String(e.reason?.message || e.reason)));`;
  const start = own ? `import ${JSON.stringify(app)};` : `import App from ${JSON.stringify(app)};\nimport { createElement } from "react";\nimport { createRoot } from "react-dom/client";\ncreateRoot(document.getElementById("root")).render(createElement(App));`;
  return page(base(name), `body{margin:0}\n${css.join("\n").replace(/<\/style/gi, "<\\/style")}`, `<div id="root"></div>\n${source("react", name, text)}\n<script>\n${guard}\n</script>\n<script type="module">\n${start}\n</script>`, head);
}

/* ---------- tables ---------- */
export const TABLE_JS = String.raw`
function rowsOf(s){ // quoted fields may hold separators, line breaks and doubled quotes
  s=s.replace(/^\ufeff/,"").replace(/^sep=(.)\r?\n/i,"");
  const line=s.slice(0,s.search(/\n|$/)).replace(/"[^"]*"/g,""),sep=[",",";","\t","|"].map((c)=>[line.split(c).length,c]).sort((a,b)=>b[0]-a[0])[0][1];
  const rows=[];let row=[],cell="",q=false;
  for(let i=0;i<s.length;i++){const c=s[i];
    if(q){if(c!=='"')cell+=c;else if(s[i+1]==='"'){cell+='"';i++}else q=false}
    else if(c==='"'&&!cell.trim()){cell="";q=true}
    else if(c===sep){row.push(cell);cell=""}
    else if(c==="\n"){row.push(cell.replace(/\r$/,""));rows.push(row);row=[];cell=""}
    else cell+=c}
  if(cell||row.length){row.push(cell);rows.push(row)}
  return rows.filter((r)=>r.some((x)=>x.trim()));
}
function numberOf(s,dotted){ // 1.234.567,5 (Việt Nam) and 1,234,567.5 both count; codes with a leading zero stay text
  s=s.replace(/[\s₫$€%]|đ$/g,"");
  if(!/^[-+]?(\d[\d.,]*)$/.test(s)||/^[-+]?0\d/.test(s))return NaN;
  const dots=s.split(".").length-1,commas=s.split(",").length-1;
  if(dots&&commas)s=s.lastIndexOf(",")>s.lastIndexOf(".")?s.replace(/\./g,"").replace(",","."):s.replace(/,/g,"");
  else if(dots>1||dots&&dotted)s=s.replace(/\./g,"");
  else if(commas)s=commas>1||/,\d{3}$/.test(s)?s.replace(/,/g,""):s.replace(",",".");
  return Number(s);
}
// A lone dot is a decimal point, unless every dot in the column stands before exactly three digits: then 1.500 is 1500.
const isDotted=(cells)=>cells.every((x)=>!x.includes(".")||/^[^\d.]*[1-9]\d{0,2}(\.\d{3})+(,\d+)?[^\d.,]*$/.test(x.trim()));`;
const TABLE_CSS = `table{border-collapse:separate;border-spacing:0;min-width:100%}th,td{border-bottom:1px solid var(--line);border-right:1px solid var(--line);padding:.35rem .75rem;text-align:left;vertical-align:top;max-width:32rem;overflow-wrap:break-word}td{white-space:pre-wrap}@media(max-width:40rem){th,td{max-width:16rem}}
th{position:sticky;top:0;background:var(--soft);padding:0;font-weight:600;white-space:nowrap}th button{all:unset;box-sizing:border-box;display:block;width:100%;padding:.45rem .75rem;cursor:pointer}th button:hover{color:var(--accent)}th button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.r{text-align:right;font-variant-numeric:tabular-nums}tbody tr:hover td{background:var(--soft)}#none{padding:3rem 1rem;text-align:center;color:var(--dim)}`;
const TABLE_APP = String.raw`${TABLE_JS}
const all=rowsOf(text),head=all.shift()||[],wide=all.reduce((n,r)=>Math.max(n,r.length),head.length),cols=Array.from({length:wide},(_,i)=>i);
const isNum=cols.map((i)=>{const s=all.slice(0,300).map((r)=>r[i]||"").filter((x)=>x.trim());return s.length>0&&s.every((x)=>!Number.isNaN(numberOf(x)))});
const dotted=cols.map((i)=>isNum[i]&&isDotted(all.map((r)=>r[i]||"")));
const fold=(s)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[đĐ]/g,"d").toLowerCase(),coll=new Intl.Collator("vi",{numeric:true});
let shown=all,at=0,sort=[-1,1],folded;
const table=make("table"),tr=table.createTHead().insertRow(),body=table.createTBody(),end=make("div"),none=make("div","",t("Không có dòng nào khớp","No matching rows"));none.id="none";
const marks=cols.map((i)=>{const th=make("th",isNum[i]?"r":""),b=make("button","",(head[i]||"").trim()||t("Cột ","Column ")+(i+1));th.scope="col";b.type="button";b.title=t("Bấm để sắp xếp","Click to sort");b.onclick=()=>{sort=sort[0]===i?(sort[1]===1?[i,-1]:[-1,1]):[i,1];draw()};th.append(b);tr.append(th);return[th,b,b.textContent]});
const more=()=>{const f=document.createDocumentFragment();for(const r of shown.slice(at,at+=200)){const t=make("tr");for(const i of cols)t.append(make("td",isNum[i]?"r":"",r[i]||""));f.append(t)}body.append(f)};
function draw(){
  const q=fold($("#q").value.trim());folded??=all.map((r)=>fold(r.join("\n")));
  shown=q?all.filter((_,i)=>folded[i].includes(q)):[...all];
  const[c,d]=sort;if(c>=0)shown.sort((a,b)=>{const x=a[c]||"",y=b[c]||"";if(!x.trim()||!y.trim())return!x.trim()-!y.trim();return d*(isNum[c]?numberOf(x,dotted[c])-numberOf(y,dotted[c])||0:coll.compare(x,y))});
  marks.forEach(([th,b,t],i)=>{th.ariaSort=i===c?(d===1?"ascending":"descending"):"none";b.textContent=i===c?t+(d===1?" ↑":" ↓"):t});
  $("#n").textContent=(q?nf.format(shown.length)+" / ":"")+nf.format(all.length)+(all.length===1?t(" dòng"," row"):t(" dòng"," rows"));
  body.textContent="";at=0;none.hidden=shown.length>0;$("#v").scrollTop=0;more();
}
$("#v").append(table,none,end);new IntersectionObserver(([e])=>{if(e.isIntersecting&&at<shown.length)more()},{root:$("#v"),rootMargin:"600px"}).observe(end);
$("#q").placeholder=$("#q").ariaLabel=t("Lọc dòng","Filter rows");$("#q").oninput=draw;draw();`;

/* ---------- JSON ---------- */
const JSON_CSS = `#v{padding:.75rem 1rem 3rem;font:13px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}details>div{padding-left:1.35rem}summary{cursor:pointer}summary:hover,.l:hover{background:var(--soft)}.l{padding-left:1.05rem;overflow-wrap:anywhere;white-space:pre-wrap}
.k{color:var(--dim)}.s{color:var(--accent)}.n,.b{color:#8a5300}@media(prefers-color-scheme:dark){.n,.b{color:#e6b45c}}.c{color:var(--dim)}#v button{margin:.25rem 0 .5rem 1.05rem;font:inherit;padding:.1rem .6rem;min-height:0}`;
const JSON_APP = String.raw`
const count=(n,list)=>nf.format(n)+(list?n===1?t(" mục"," item"):t(" mục"," items"):n===1?t(" trường"," field"):t(" trường"," fields"));
let data;try{data=JSON.parse(text)}catch{data=text.trim().split("\n").filter((l)=>l.trim()).map((l)=>JSON.parse(l))}
function node(k,v,depth){
  const key=()=>k===null?[]:[make("span","k",typeof k==="number"?k:JSON.stringify(k)),": "];
  if(v===null||typeof v!=="object"){const l=make("div","l");l.append(...key(),make("span",v===null||typeof v==="boolean"?"b":typeof v==="number"?"n":"s",JSON.stringify(v)));return l}
  const list=Array.isArray(v),keys=list?null:Object.keys(v),n=list?v.length:keys.length,d=make("details"),s=make("summary"),box=make("div");
  s.append(...key(),make("span","c",list?"["+count(n,1)+"]":"{"+count(n)+"}"));d.append(s,box);
  let at=0;const more=()=>{const end=Math.min(n,at+300);for(;at<end;at++)box.append(node(list?at:keys[at],v[list?at:keys[at]],depth+1));if(at<n){const b=make("button","",t("Hiện thêm, còn ","Show more, remaining: ")+nf.format(n-at));b.type="button";b.onclick=()=>{b.remove();more()};box.append(b)}};
  d.ontoggle=()=>{if(d.open&&!at)more()};if(depth<2&&n<=100||!depth){d.open=true;more()}
  return d;
}
$("#v").append(node(null,data,0));
$("#n").textContent=Array.isArray(data)?count(data.length,1):data&&typeof data==="object"?count(Object.keys(data).length):"";`;
const isJson = (t: string) => {
  try { JSON.parse(t); return true; } catch { /* maybe one value per line */ }
  try { const lines = t.trim().split("\n").filter((l) => l.trim()); lines.forEach((l) => JSON.parse(l)); return lines.length > 1; } catch { return false; }
};

/* ---------- code ---------- */
const CODE_CSS = `#v{display:grid;grid-template-columns:auto 1fr;font:13px/1.65 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;tab-size:4}#v pre{margin:0;padding:.75rem 1rem 3rem;font:inherit}#v pre:first-child{position:sticky;left:0;text-align:right;color:var(--dim);background:var(--soft);border-right:1px solid var(--line);user-select:none;-webkit-user-select:none}`;
const CODE_APP = String.raw`const lines=text.replace(/\n$/,"").split("\n").length;$("#v").append(make("pre","",Array.from({length:lines},(_,i)=>i+1).join("\n")),make("pre","",text));$("#v").firstChild.ariaHidden="true";$("#n").textContent=nf.format(lines)+(lines===1?t(" dòng"," line"):t(" dòng"," lines"));`;

/* ---------- pictures ---------- */
export function gallery(title: string, pics: { name: string; url: string }[]) {
  const one = pics.length === 1;
  const css = one
    ? "body{min-height:100vh;min-height:100dvh;display:grid;place-items:center}img{display:block;max-width:100vw;max-height:100vh;max-height:100dvh;cursor:zoom-in}img.full{max-width:none;max-height:none;cursor:zoom-out}"
    : "main{max-width:72rem;margin:0 auto;padding:1.25rem 1rem 4rem}figure{margin:0 0 2rem}img{display:block;max-width:100%;height:auto;margin:0 auto;border-radius:4px}figcaption{margin-top:.5rem;text-align:center;color:var(--dim);font-size:.875rem;overflow-wrap:anywhere}";
  const img = (p: { name: string; url: string }, i: number) => `<img src="${p.url}" alt="${esc(base(p.name))}"${i > 1 ? ' loading="lazy"' : ""}>`;
  return page(title, `${CSS}\n${css}`, one
    ? `${img(pics[0], 0)}\n<script>document.querySelector("img").onclick=(e)=>e.target.classList.toggle("full")</script>`
    : `<main>\n${pics.map((p, i) => `<figure>${img(p, i)}<figcaption>${esc(p.name.split("/").pop()!)}</figcaption></figure>`).join("\n")}\n</main>`);
}

/* ---------- several pages that link to each other ---------- */
// Runs inside each page of the set: a link to a sibling asks the outer page to switch, and takes the page's stored data along.
const TRAVEL = String.raw`(()=>{
const kept=/*anyview-kept*/{};for(const k in kept)for(const[n,v]of Object.entries(kept[k]))window[k].setItem(n,v);
const go=(e,href)=>{if(e.defaultPrevented||!href||/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href))return;e.preventDefault();
  if(href[0]==="#"){const id=decodeURIComponent(href.slice(1));if(id)(document.getElementById(id)||document.getElementsByName(id)[0])?.scrollIntoView();else scrollTo(0,0)}else anyviewGo(href)};
window.anyviewGo=(href)=>parent.postMessage({anyview:String(href),kept:{localStorage:{...localStorage},sessionStorage:{...sessionStorage}}},"*");
addEventListener("click",(e)=>{const a=e.composedPath().find((x)=>x.localName==="a"||x.localName==="area");if(a&&!e.button&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!a.hasAttribute("download"))go(e,a.getAttribute("href"))});
addEventListener("submit",(e)=>go(e,e.target.getAttribute("action")));
})()`;
// The outer page. The page on show lives in the address after "#", so Back, Forward and a copied address all work.
const SHELL = String.raw`(()=>{
const pages=JSON.parse(document.getElementById("anyview-pages").textContent),frame=document.querySelector("iframe"),start=frame.dataset.start;pages[start]=frame.srcdoc;
let at=start,kept={},spot="";
const clean=(p)=>{const out=[];for(const s of p.split("/"))if(s==="..")out.pop();else if(s&&s!==".")out.push(s);return out.join("/")};
const find=(p)=>[p,p+"/index.html",p+".html",p+".htm"].map(clean).find((x)=>Object.hasOwn(pages,x));
const read=()=>{const[p,id=""]=location.hash.slice(2).split("#").map((x)=>{try{return decodeURIComponent(x)}catch{return x}});return[find(p)??start,id]};
const show=()=>{const[p,id]=read();spot=id;if(p!==at){at=p;frame.srcdoc=pages[p].replace("/*anyview-kept*/{}",()=>JSON.stringify(kept).replace(/</g,"\\u003c"))}else jump()};
const jump=()=>{document.title=new DOMParser().parseFromString(pages[at],"text/html").title||document.title;if(spot)frame.contentWindow.postMessage({anyviewSpot:spot},"*")};
frame.onload=jump;addEventListener("hashchange",show);
addEventListener("message",(e)=>{if(e.source!==frame.contentWindow||typeof e.data?.anyview!=="string")return;
  const[path,id]=e.data.anyview.split("#"),p=path.split("?")[0],to=find((p[0]==="/"?"":at.slice(0,at.lastIndexOf("/")+1))+(p||at));
  if(!to)return;kept=e.data.kept||kept;const hash="#/"+encodeURI(to)+(id?"#"+id:"");if(location.hash===hash)show();else location.hash=hash});
if(location.hash.startsWith("#/"))show();
})()`;
const SPOT = 'addEventListener("message",(e)=>{const id=e.source===parent&&e.data?.anyviewSpot;if(id)(document.getElementById(id)||document.getElementsByName(id)[0])?.scrollIntoView()});';
const dirOf = (p: string) => p.slice(0, p.lastIndexOf("/") + 1);

// Which pages of a set this one leads to: links, form targets, and `location.href = "about.html"` in its scripts.
const JUMP = /\b(?:(?:window|document|self|top|parent)\.)*location(?:\.href)?\s*(?:=(?!=)\s*|\.(?:assign|replace)\(\s*)(["'])([^"'\n]+?)\1\)?/g;
export function linksTo(html: string, path: string, all: string[]) {
  const seen = new Set<string>();
  for (const m of html.matchAll(/<(?:a|area|form)\b[^>]*?\s(?:href|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) seen.add(m[1] ?? m[2] ?? m[3]);
  for (const m of html.matchAll(JUMP)) seen.add(m[2]);
  const out = new Set<string>();
  for (const ref of seen) {
    if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) continue;
    for (let dir = dirOf(path); ; dir = dirOf(dir.slice(0, -1))) {
      const parts: string[] = [];
      for (const s of (dir + ref.split(/[?#]/)[0]).split("/")) { if (s === "..") parts.pop(); else if (s && s !== ".") parts.push(s); }
      const want = parts.join("/"), hit = all.find((p) => p === want || p === `${want}.html` || p === `${want ? `${want}/` : ""}index.html`);
      if (hit && hit !== path) out.add(hit);
      if (hit || !dir || !ref.startsWith("/")) break; // "/x" starts at the site's root, which can be any folder above the page
    }
  }
  return [...out];
}
export function site(pages: { path: string; html: string }[], start: string) {
  const ready = pages.map(({ path, html }) => {
    const text = html.replace(JUMP, (all, q: string, href: string) => (linksTo(`<a href=${q}${href}${q}>`, path, pages.map((p) => p.path)).length ? `anyviewGo(${q}${href}${q})` : all));
    const at = preludeOffset(text);
    return [path, `${text.slice(0, at)}${prelude()}<script>${TRAVEL};${SPOT}</script>${text.slice(at)}`] as const;
  });
  const first = ready.find(([p]) => p === start)![1], title = /<title[^>]*>([^<]*)</i.exec(first)?.[1].trim() || base(start);
  const rest = JSON.stringify(Object.fromEntries(ready.filter(([p]) => p !== start))).replace(/</g, "\\u003c");
  return `<!doctype html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${title}</title>\n<style>html,body{height:100%;margin:0}iframe{display:block;width:100%;height:100%;border:0;background:#fff}</style>\n</head>\n<body>\n<iframe data-start="${esc(start)}" title="${title.replace(/"/g, "&#34;")}" srcdoc="${first.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></iframe>\n<script type="application/json" id="anyview-pages">${rest}</script>\n<script>\n${SHELL}\n</script>\n</body>\n</html>\n`;
}

/* ---------- one entrance ---------- */
export async function toPage(kind: Exclude<Kind, "html" | "image">, name: string, text: string, local: Local = async () => null, get: typeof fetch = (...a) => fetch(...a)): Promise<string> {
  text = text.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  if (kind === "md") return markdown(name, text);
  if (kind === "text") return prose(name, text);
  if (kind === "react") return react(name, text, local, get);
  if (kind === "table") return viewer(kind, name, text, TABLE_CSS, TABLE_APP, '<input id="q" type="search" placeholder="Lọc dòng" aria-label="Lọc dòng">');
  if (kind === "json" && isJson(text)) return viewer(kind, name, text, JSON_CSS, JSON_APP);
  return viewer("code", name, text, CODE_CSS, CODE_APP);
}
