// Two languages, written side by side where they are used: tr("Tải file lên", "Upload a file").
// The choice is made once per page load, so texts kept in constants are right too; switching reloads the page.
export type Lang = "vi" | "en";

// The same rule as shared/lang.js on the server: what the person picked, else Vietnamese for anyone whose browser lists it.
// Tests load this file in Node, where there is no page to ask.
function detect(): Lang {
  if (typeof document === "undefined" || typeof navigator === "undefined") return "vi";
  const picked = /(?:^|;\s*)lang=(vi|en)(?:;|$)/.exec(document.cookie)?.[1];
  if (picked) return picked as Lang;
  return (navigator.languages ?? [navigator.language]).some((l) => /^vi\b/i.test(l)) ? "vi" : "en";
}
export const lang = detect();
export const LOCALE = lang === "vi" ? "vi-VN" : "en-GB";
export const tr = <A, B = A>(vi: A, en: B): A | B => (lang === "vi" ? vi : en);
// English needs it: 1 page, 2 pages.
export const many = (n: number, one: string, more: string) => (n === 1 ? one : more);

export const TERMS = tr("/quy-dinh.html", "/terms.html");
export const OTHER = tr({ lang: "en", name: "English" } as const, { lang: "vi", name: "Tiếng Việt" } as const);
export function setLang(to: Lang) {
  document.cookie = `lang=${to}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  location.reload();
}
if (typeof document !== "undefined") {
  document.documentElement.lang = lang;
  document.querySelector('meta[name="description"]')?.setAttribute("content", tr("Đưa một file lên, nhận link gửi người khác xem.", "Upload a file, get a link to send."));
}
