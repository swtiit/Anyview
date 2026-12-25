import { LOCALE, many, tr } from "./i18n";
const nf = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
export function size(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${nf.format(b / 1024)} KB`;
  if (b < 1024 ** 3) return `${nf.format(b / 1024 ** 2)} MB`;
  return `${nf.format(b / 1024 ** 3)} GB`;
}
export const num = (n: number) => new Intl.NumberFormat(LOCALE).format(n);
export const fullDate = (t: number) => new Date(t).toLocaleString(LOCALE, { dateStyle: "medium", timeStyle: "short" });
export const shortDate = (t: number) => new Date(t).toLocaleDateString(LOCALE, { day: "numeric", month: tr("numeric", "short") });
export function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return tr("vừa xong", "just now");
  if (s < 3600) return tr(`${Math.floor(s / 60)} phút trước`, `${Math.floor(s / 60)} min ago`);
  if (s < 86400) return tr(`${Math.floor(s / 3600)} giờ trước`, `${Math.floor(s / 3600)} ${many(Math.floor(s / 3600), "hour", "hours")} ago`);
  if (s < 86400 * 7) return tr(`${Math.floor(s / 86400)} ngày trước`, `${Math.floor(s / 86400)} ${many(Math.floor(s / 86400), "day", "days")} ago`);
  return new Date(t).toLocaleDateString(LOCALE, tr(undefined, { dateStyle: "medium" }));
}
export function left(t: number) {
  const s = (t - Date.now()) / 1000;
  if (s < 3600) return tr(`còn ${Math.max(1, Math.ceil(s / 60))} phút`, `${Math.max(1, Math.ceil(s / 60))} min left`);
  if (s < 86400) return tr(`còn ${Math.ceil(s / 3600)} giờ`, `${Math.ceil(s / 3600)} ${many(Math.ceil(s / 3600), "hour", "hours")} left`);
  return tr(`còn ${Math.ceil(s / 86400)} ngày`, `${Math.ceil(s / 86400)} ${many(Math.ceil(s / 86400), "day", "days")} left`);
}
export const isExpired = (expiresAt: number | null) => expiresAt != null && expiresAt <= Date.now();
// For searching: "bao cao" finds "Báo cáo".
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
