// Two languages for what the server says: t("Không có trang này.", "There is no such page.").
// The same rule as web/src/lib/i18n.ts: what the person picked, else Vietnamese for anyone whose browser lists it.
// A request that names no language (curl, scripts) gets Vietnamese.
import { AsyncLocalStorage } from "node:async_hooks";

const now = new AsyncLocalStorage();
export const pickLang = (cookies, accept) =>
  /(?:^|;\s*)lang=(vi|en)(?:;|$)/.exec(cookies || "")?.[1] ?? (!accept || /(?:^|,)\s*vi\b/i.test(accept) ? "vi" : "en");
export const speak = (req, fn) => now.run(pickLang(req.headers.get("cookie"), req.headers.get("accept-language")), fn);
export const lang = () => now.getStore() ?? "vi";
export const t = (vi, en) => (lang() === "en" ? en : vi);
