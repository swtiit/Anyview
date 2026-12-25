import { tr } from "./i18n";
// Reading an uploaded .html file in the browser, before it goes to the worker.
export const MAX_BYTES = 10 * 1024 * 1024;
const PBKDF2_ITER = 100_000; // the most Cloudflare Workers' WebCrypto allows; the viewer page uses the same

export function titleFrom(html: string, fallback: string) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const t = m && new DOMParser().parseFromString(m[1], "text/html").body.textContent?.trim();
  return t || fallback.replace(/\.[a-z0-9]{1,5}$/i, "");
}

// Bytes to text. Files saved by old Vietnamese editors are often windows-1258; others still say "windows-1252" in a
// <meta> although an editor has long since saved them as UTF-8. Real UTF-8 with accents in it can't be read by chance,
// so it wins over what the file says about itself.
export function decodeHtml(buf: ArrayBuffer): { html: string; charset: string; note?: string } {
  const b = new Uint8Array(buf);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { html: new TextDecoder("utf-8").decode(b), charset: "utf-8" };
  if (b[0] === 0xff && b[1] === 0xfe) return { html: new TextDecoder("utf-16le").decode(b), charset: "utf-16le" };
  if (b[0] === 0xfe && b[1] === 0xff) return { html: new TextDecoder("utf-16be").decode(b), charset: "utf-16be" };
  const said = declaredCharset(new TextDecoder("latin1").decode(b.subarray(0, 4096)));
  const other = said && !/^utf-?(8|16.*)$/.test(said) ? said : null; // a file whose <meta> can be read as ASCII isn't UTF-16
  // windows-1258 writes tones as separate combining marks; NFC makes titles searchable and comparable
  const read = (label: string) => { try { return { html: new TextDecoder(label).decode(b).normalize("NFC"), charset: label }; } catch { return null; } };
  try {
    const html = new TextDecoder("utf-8", { fatal: true }).decode(b);
    // ASCII only: nothing to tell them apart, and in iso-2022-jp even ASCII bytes spell other letters
    return (other && !/[^\x00-\x7f]/.test(html) && read(other)) || { html, charset: "utf-8" };
  } catch { /* not UTF-8 */ }
  const own = other && read(other);
  if (own) return own;
  if (said && !other) return { html: new TextDecoder("utf-8").decode(b), charset: "utf-8", note: tr("File ghi là UTF-8 nhưng có ký tự hỏng; vài chữ có thể hiện sai.", "The file says it is UTF-8 but has broken characters in it; a few letters may look wrong.") };
  return { ...read("windows-1258")!, note: tr("File không phải UTF-8, đã đọc theo bảng mã Windows-1258 (tiếng Việt).", "The file isn't UTF-8, so it was read as Windows-1258 (Vietnamese).") };
}
const declaredCharset = (html: string) => /<meta[^>]+charset\s*=\s*["']?\s*([\w.:-]+)/i.exec(html)?.[1].toLowerCase();
// Pages are kept as UTF-8. Saved to disk, one that still says otherwise in its <meta> needs a byte order mark to be read right.
export const needsMark = (html: string) => !/^utf-?8$/.test(declaredCharset(html.slice(0, 4096)) ?? "utf-8");

// Files the page asks for by relative path. Only the .html itself is uploaded, so these will be missing for every viewer.
export function findMissing(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const base = doc.querySelector("base[href]")?.getAttribute("href") || "";
  const absolute = /^([a-z][a-z0-9+.-]*:|\/\/)/i;
  if (absolute.test(base)) return [];
  const out = new Set<string>();
  const add = (u: string | null) => {
    u = (u || "").trim();
    if (!u || u.startsWith("#") || absolute.test(u) || u.startsWith("{{") || u.startsWith("${")) return;
    out.add(u.split(/[?#]/)[0]);
  };
  const pick = (sel: string, attr: string) => doc.querySelectorAll(sel).forEach((el) => add(el.getAttribute(attr)));
  pick("img[src], script[src], iframe[src], source[src], video[src], audio[src], embed[src], track[src], input[type=image][src]", "src");
  pick("link[href]:not([rel~=canonical]):not([rel~=alternate]):not([rel~=preconnect]):not([rel~=dns-prefetch])", "href");
  pick("video[poster]", "poster");
  pick("object[data]", "data");
  doc.querySelectorAll("img[srcset], source[srcset]").forEach((el) =>
    el.getAttribute("srcset")!.split(",").forEach((part) => add(part.trim().split(/\s+/)[0])));
  const css = [...doc.querySelectorAll("style")].map((s) => s.textContent).join("\n") +
    [...doc.querySelectorAll("[style]")].map((e) => e.getAttribute("style")).join("\n");
  for (const m of css.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi)) add(m[2]);
  for (const m of css.matchAll(/@import\s+(["'])([^"']+)\1/gi)) add(m[2]);
  return [...out];
}

export type Prepared = { html: string; bytes: number; meta: { name: string; file: string; charset: string; charsetNote: string; missing: string[]; version?: number } };
export const prepare = (html: string, file: string, charset = "utf-8", charsetNote = ""): Prepared =>
  ({ html, bytes: new Blob([html]).size, meta: { name: titleFrom(html, file), file, charset, charsetNote, missing: findMissing(html) } });

// The browser does the slow PBKDF2; the worker stores only a SHA-256 of the result.
const b64 = (u8: Uint8Array) => btoa(String.fromCharCode(...u8));
export async function linkProof(pw: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITER }, key, 256);
  return { salt: b64(salt), proof: b64(new Uint8Array(bits)) };
}
