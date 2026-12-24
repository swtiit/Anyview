const nf = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
export function size(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 ** 2) return `${nf.format(b / 1024)} KB`;
  if (b < 1024 ** 3) return `${nf.format(b / 1024 ** 2)} MB`;
  return `${nf.format(b / 1024 ** 3)} GB`;
}
export const num = (n: number) => new Intl.NumberFormat("vi-VN").format(n);
export const fullDate = (t: number) => new Date(t).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short" });
export const shortDate = (t: number) => new Date(t).toLocaleDateString("vi-VN", { day: "numeric", month: "numeric" });
export function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "vừa xong";
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} ngày trước`;
  return new Date(t).toLocaleDateString("vi-VN");
}
export function left(t: number) {
  const s = (t - Date.now()) / 1000;
  if (s < 3600) return `còn ${Math.max(1, Math.ceil(s / 60))} phút`;
  if (s < 86400) return `còn ${Math.ceil(s / 3600)} giờ`;
  return `còn ${Math.ceil(s / 86400)} ngày`;
}
export const isExpired = (expiresAt: number | null) => expiresAt != null && expiresAt <= Date.now();
// For searching: "bao cao" finds "Báo cáo".
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
