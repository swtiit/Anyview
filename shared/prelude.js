// Every uploaded page runs in a CSP sandbox with an opaque origin (see xem/src/index.js), where merely touching
// localStorage or document.cookie throws and stops the page's own script. This script goes in right after the
// doctype and swaps in versions that live in memory, so such pages still work; what they store is gone on reload.
// The app's preview uses it too, so preview and shared link behave the same.
export const PRELUDE_VERSION = 2; // part of the viewer's ETag: bump when the output below changes

// Kept as text, not as functions: bundlers rewrite function bodies (wrangler adds __name helpers) and the page has none of those.
const BOOT = String.raw`function boot() {
  const w = window, d = document;
  d.currentScript?.remove();
  const store = () => {
    const m = new Map();
    const api = {
      getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
      setItem: (k, v) => { m.set(String(k), String(v)); },
      removeItem: (k) => { m.delete(String(k)); },
      clear: () => m.clear(),
      key: (i) => [...m.keys()][i] ?? null,
    };
    return new Proxy(api, {
      get: (t, k) => (k === "length" ? m.size : k in t ? t[k] : m.get(k)),
      set: (t, k, v) => { m.set(String(k), String(v)); return true; },
      has: (t, k) => k in t || m.has(k),
      deleteProperty: (t, k) => { m.delete(k); return true; },
      ownKeys: () => [...m.keys()],
      getOwnPropertyDescriptor: (t, k) => (m.has(k) ? { value: m.get(k), enumerable: true, configurable: true, writable: true } : undefined),
    });
  };
  for (const name of ["localStorage", "sessionStorage"]) {
    try { w[name].length; } catch { Object.defineProperty(w, name, { configurable: true, value: store() }); }
  }
  try { d.cookie; } catch {
    const jar = new Map();
    Object.defineProperty(d, "cookie", {
      configurable: true,
      get: () => [...jar].map((p) => p.join("=")).join("; "),
      set: (s) => {
        const [pair, ...attrs] = String(s).split(";");
        const i = pair.indexOf("="), k = pair.slice(0, i).trim();
        const gone = attrs.some((a) => { const [n, v] = a.trim().split("="); return /^max-age$/i.test(n) ? Number(v) <= 0 : /^expires$/i.test(n) && Date.parse(v) < Date.now(); });
        if (gone) jar.delete(k); else jar.set(k, pair.slice(i + 1).trim());
      },
    });
  }
}`;

// Small, translucent and closable, in a closed shadow root so the page's CSS and this can't affect each other.
const REPORT = String.raw`function report(href) {
  document.addEventListener("DOMContentLoaded", () => {
    const host = document.createElement("div");
    host.style.cssText = "all:initial;position:fixed;right:6px;bottom:6px;z-index:2147483647";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = '<style>div{display:flex;align-items:center;background:rgba(243,245,250,.92);border:1px solid #b7c0d6;border-radius:14px;font:500 11px/1 system-ui,sans-serif;opacity:.85}a,button{all:unset;box-sizing:border-box;color:#3f4966;cursor:pointer;padding:7px 4px 7px 10px}button{padding:7px 10px 7px 4px;font-size:13px}a:focus-visible,button:focus-visible{outline:2px solid #1f3fbf;border-radius:12px}@media print{div{display:none}}</style><div><a target="_blank" rel="noopener nofollow">Báo vi phạm</a><button type="button" aria-label="Ẩn nút báo vi phạm">×</button></div>';
    root.querySelector("a").href = href;
    root.querySelector("button").onclick = () => host.remove();
    document.body.append(host);
  });
}`;

export const prelude = (reportHref = null) =>
  `<script>(${BOOT})();${reportHref ? `(${REPORT})(${JSON.stringify(reportHref)});` : ""}</script>`;

// Where the script can go without pushing the page into quirks mode: after the doctype, or at the very start if there is
// none. A browser still accepts a doctype after blanks, comments and <?xml …?>. These are skipped one at a time: a single
// expression with a repeated group took seconds on a page that opens with thirty comments, and stopped the server meanwhile.
const LEAD = /\s+|<!--(?:-?>|[\s\S]*?--!?>)|<\?[^>]*>/y;
const DOCTYPE = /<!doctype[^>]*>/iy;
export function preludeOffset(text) {
  const start = text.startsWith("\u00ef\u00bb\u00bf") ? 3 : 0; // a UTF-8 byte order mark, seen one byte per character
  let at = start;
  for (LEAD.lastIndex = at; LEAD.test(text); LEAD.lastIndex = at) at = LEAD.lastIndex;
  DOCTYPE.lastIndex = at;
  return DOCTYPE.test(text) ? DOCTYPE.lastIndex : start;
}
export function withPrelude(html) {
  const at = preludeOffset(html.slice(0, 16384));
  return html.slice(0, at) + prelude() + html.slice(at);
}
