// Reading an uploaded .html file in the browser, before it goes to the worker.
export const MAX_BYTES = 10 * 1024 * 1024;
const PBKDF2_ITER = 100_000; // the most Cloudflare Workers' WebCrypto allows; the viewer page uses the same

export function titleFrom(html: string, fallback: string) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const t = m && new DOMParser().parseFromString(m[1], "text/html").body.textContent?.trim();
  return t || fallback.replace(/\.html?$/i, "");
}

// Honour a BOM or <meta charset> the way a browser would; files saved by old Vietnamese editors are often windows-1258.
export function decodeHtml(buf: ArrayBuffer): { html: string; charset: string; note?: string } {
  const b = new Uint8Array(buf);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { html: new TextDecoder("utf-8").decode(b), charset: "utf-8" };
  if (b[0] === 0xff && b[1] === 0xfe) return { html: new TextDecoder("utf-16le").decode(b), charset: "utf-16le" };
  if (b[0] === 0xfe && b[1] === 0xff) return { html: new TextDecoder("utf-16be").decode(b), charset: "utf-16be" };
  const head = new TextDecoder("latin1").decode(b.subarray(0, 4096));
  const declared = /<meta[^>]+charset\s*=\s*["']?\s*([\w.:-]+)/i.exec(head)?.[1].toLowerCase();
  if (declared && declared !== "utf-8" && declared !== "utf8") {
    // windows-1258 writes tones as separate combining marks; NFC makes titles searchable and comparable
    try { return { html: new TextDecoder(declared).decode(b).normalize("NFC"), charset: declared }; } catch { /* unknown label */ }
  }
  try {
    return { html: new TextDecoder("utf-8", { fatal: true }).decode(b), charset: "utf-8" };
  } catch {
    if (declared) return { html: new TextDecoder("utf-8").decode(b), charset: "utf-8", note: "File ghi là UTF-8 nhưng có ký tự hỏng; vài chữ có thể hiện sai." };
    return { html: new TextDecoder("windows-1258").decode(b).normalize("NFC"), charset: "windows-1258", note: "File không phải UTF-8, đã đọc theo bảng mã Windows-1258 (tiếng Việt)." };
  }
}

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

export type Prepared = { html: string; meta: { name: string; file: string; charset: string; charsetNote: string; missing: string[] } };
export async function prepare(file: File): Promise<Prepared> {
  const d = decodeHtml(await file.arrayBuffer());
  return { html: d.html, meta: { name: titleFrom(d.html, file.name), file: file.name, charset: d.charset, charsetNote: d.note || "", missing: findMissing(d.html) } };
}

// The browser does the slow PBKDF2; the worker stores only a SHA-256 of the result.
const b64 = (u8: Uint8Array) => btoa(String.fromCharCode(...u8));
export async function linkProof(pw: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITER }, key, 256);
  return { salt: b64(salt), proof: b64(new Uint8Array(bits)) };
}
