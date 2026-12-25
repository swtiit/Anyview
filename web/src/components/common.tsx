import { useState } from "react";
import { AlertCircle, Ban, Clock, Copy, Lock, RotateCw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { pageSource } from "@/lib/api";
import { fullDate, isExpired, left, shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { many, tr } from "@/lib/i18n";

export function EmptyState({ icon: Icon, title, children, action }: { icon?: React.ElementType; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-12 text-center">
      {Icon && <div className="mb-3 grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><Icon className="size-5" /></div>}
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {children && <p className="mt-1 text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-sm flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 grid size-11 place-items-center rounded-full bg-danger-soft text-destructive"><AlertCircle className="size-5" /></div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{error instanceof Error ? error.message : tr("Có lỗi xảy ra.", "Something went wrong.")}{tr(" Dữ liệu vẫn còn trên máy chủ, chỉ là lần này chưa lấy về được.", " Your data is still on the server; it just couldn't be fetched this time.")}</p>
      <Button variant="outline" className="mt-4" onClick={onRetry}><RotateCw />{tr("Thử lại", "Try again")}</Button>
    </div>
  );
}

export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label={tr("Đang tải", "Loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b px-4 py-3">
          <Skeleton className="h-10 w-14" />
          <div className="flex-1 space-y-2"><Skeleton className="h-3.5" style={{ width: `${45 + ((i * 17) % 35)}%` }} /><Skeleton className="h-3 w-1/3" /></div>
        </div>
      ))}
    </div>
  );
}

export function UserAvatar({ name, email, picture, className }: { name?: string | null; email: string; picture?: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  const initial = (name || email).trim()[0]?.toUpperCase();
  return (
    <span className={cn("grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-sm font-semibold text-muted-foreground", className)}>
      {picture && !broken
        ? <img src={picture} alt="" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(true)} />
        : initial}
    </span>
  );
}

type Status = { hidden?: boolean; expiresAt: number | null; hasPass: boolean; missingCount: number; openReports?: number };
// One vocabulary for page state everywhere: list rows, detail header, admin tables.
export function StatusBadges({ s, compact = false }: { s: Status; compact?: boolean }) {
  const out: React.ReactNode[] = [];
  if (s.hidden) out.push(<Badge key="h" className="bg-danger-soft text-destructive"><Ban />{tr("Đã bị gỡ", "Taken down")}</Badge>);
  if (s.openReports) out.push(<Badge key="r" className="bg-danger-soft text-destructive"><AlertCircle />{s.openReports}{tr(" báo cáo", ` ${many(s.openReports, "report", "reports")}`)}</Badge>);
  if (isExpired(s.expiresAt)) out.push(<Badge key="e" className="bg-danger-soft text-destructive"><Clock />{tr("Hết hạn", "Expired")}</Badge>);
  else if (s.expiresAt) out.push(<Badge key="e" variant="secondary" title={tr(`Hết hạn ${fullDate(s.expiresAt)}`, `Expires ${fullDate(s.expiresAt)}`)}><Clock />{compact ? shortDate(s.expiresAt) : left(s.expiresAt)}</Badge>);
  if (s.hasPass) out.push(<Badge key="p" variant="secondary" title={tr("Cần mật khẩu", "Password required")}><Lock />{compact ? null : tr("Mật khẩu", "Password")}</Badge>);
  if (s.missingCount) out.push(<Badge key="m" className="bg-warn-soft text-warn" title={tr(`Thiếu ${s.missingCount} file đi kèm`, `${s.missingCount} linked ${many(s.missingCount, "file", "files")} missing`)}><TriangleAlert />{compact ? s.missingCount : tr(`Thiếu ${s.missingCount} file`, `${s.missingCount} ${many(s.missingCount, "file", "files")} missing`)}</Badge>);
  return out.length ? <span className="flex flex-wrap items-center gap-1">{out}</span> : null;
}

// Page sources already fetched, last used at the end. The longest unused go once all of them pass this many characters.
const HELD_MAX = 48 * 1024 * 1024;
const sources = new Map<string, { text: Promise<string>; length: number }>();
function hold(key: string, text: Promise<string>) {
  const entry = { text, length: 0 };
  sources.set(key, entry);
  text.then((s) => {
    entry.length = s.length;
    let sum = 0;
    for (const [k, e] of [...sources].reverse()) if ((sum += e.length) > HELD_MAX) sources.delete(k);
  }, () => sources.delete(key));
  return text;
}
// A version number always stands for the same file, whether that is the one in use or (`old`) one kept from before.
export function cachedSource(id: string, version: number, old = false) {
  const key = `${id}@${version}`, had = sources.get(key);
  if (!had) return hold(key, pageSource(id, version, old));
  sources.delete(key);
  sources.set(key, had);
  return had.text;
}
export function primeSource(id: string, version: number, html: string) { hold(`${id}@${version}`, Promise.resolve(html)); }

export async function copyText(text: string, done = tr("Đã sao chép link.", "Link copied.")) {
  try { await navigator.clipboard.writeText(text); toast.success(done); }
  catch { toast.error(tr("Trình duyệt chặn sao chép. Bôi đen rồi nhấn Ctrl/⌘ + C.", "Your browser blocked copying. Select the text and press Ctrl/⌘ + C.")); }
}

export function CodeBlock({ text, copied = tr("Đã sao chép.", "Copied."), className }: { text: string; copied?: string; className?: string }) {
  return (
    <div className={cn("relative rounded-md border bg-card", className)}>
      <pre tabIndex={0} className="overflow-x-auto p-3 pr-28 font-mono text-[13px] leading-5 whitespace-pre-wrap [overflow-wrap:anywhere] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{text}</pre>
      <Button type="button" variant="outline" size="xs" className="absolute top-2 right-2" onClick={() => copyText(text, copied)}><Copy />{tr("Sao chép", "Copy")}</Button>
    </div>
  );
}
