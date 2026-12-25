import { useEffect, useRef, useState } from "react";
import { AlertCircle, Ban, Clock, Copy, FileCode2, Lock, RotateCw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { pageSource } from "@/lib/api";
import { KIND_COLOR } from "@/components/kind";
import { kindOf } from "@/lib/convert";
import { fullDate, isExpired, left, shortDate } from "@/lib/format";
import type { Page } from "@/lib/types";
import { cn } from "@/lib/utils";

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
      <p className="mt-1 text-sm text-muted-foreground">{error instanceof Error ? error.message : "Có lỗi xảy ra."} Dữ liệu vẫn còn trên máy chủ, chỉ là lần này chưa lấy về được.</p>
      <Button variant="outline" className="mt-4" onClick={onRetry}><RotateCw />Thử lại</Button>
    </div>
  );
}

export function RowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Đang tải">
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
  if (s.hidden) out.push(<Badge key="h" className="bg-danger-soft text-destructive"><Ban />Đã bị gỡ</Badge>);
  if (s.openReports) out.push(<Badge key="r" className="bg-danger-soft text-destructive"><AlertCircle />{s.openReports} báo cáo</Badge>);
  if (isExpired(s.expiresAt)) out.push(<Badge key="e" className="bg-danger-soft text-destructive"><Clock />Hết hạn</Badge>);
  else if (s.expiresAt) out.push(<Badge key="e" variant="secondary" title={`Hết hạn ${fullDate(s.expiresAt)}`}><Clock />{compact ? shortDate(s.expiresAt) : left(s.expiresAt)}</Badge>);
  if (s.hasPass) out.push(<Badge key="p" variant="secondary" title="Cần mật khẩu"><Lock />{compact ? null : "Mật khẩu"}</Badge>);
  if (s.missingCount) out.push(<Badge key="m" className="bg-warn-soft text-warn" title={`Thiếu ${s.missingCount} file đi kèm`}><TriangleAlert />{compact ? s.missingCount : `Thiếu ${s.missingCount} file`}</Badge>);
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

// The real page, scaled down, scripts off. Loads only when scrolled into view.
// Past this size a thumbnail costs more to download and lay out than it is worth in a list.
const THUMB_MAX = 1024 * 1024;
const NEEDS_SCRIPT = new Set(["react", "table", "json", "code"]); // these draw themselves, so without scripts they are blank
export function Thumb({ page: { id, version, size: bytes, file }, className }: { page: Page; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [html, setHtml] = useState<string | null>(null);
  const label = NEEDS_SCRIPT.has(kindOf(file) ?? "") ? file.split(".").pop()!.toUpperCase() : "";
  useEffect(() => {
    const el = ref.current;
    setHtml(null);
    if (!el || bytes > THUMB_MAX || label) return;
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      cachedSource(id, version).then(setHtml).catch(() => {});
    }, { rootMargin: "160px" });
    io.observe(el);
    return () => io.disconnect();
  }, [id, version, bytes, label]);
  return (
    <span ref={ref} aria-hidden="true" style={label ? { background: KIND_COLOR[kindOf(file)!] } : undefined} className={cn("relative grid h-11 w-16 shrink-0 place-items-center overflow-hidden rounded border bg-frame text-muted-foreground/50", className)}>
      {label ? <span className="text-[13px] font-semibold text-background">{label}</span>
        : html === null ? <FileCode2 className="size-4" />
        : <iframe sandbox="" tabIndex={-1} srcDoc={html} title="" className="pointer-events-none absolute top-0 left-0 h-[880px] w-[1280px] origin-top-left scale-[.05] border-0 bg-white scheme-light-dark" />}
    </span>
  );
}

export async function copyText(text: string, done = "Đã sao chép link.") {
  try { await navigator.clipboard.writeText(text); toast.success(done); }
  catch { toast.error("Trình duyệt chặn sao chép. Bôi đen rồi nhấn Ctrl/⌘ + C."); }
}

export function CodeBlock({ text, copied = "Đã sao chép.", className }: { text: string; copied?: string; className?: string }) {
  return (
    <div className={cn("relative rounded-md border bg-card", className)}>
      <pre tabIndex={0} className="overflow-x-auto p-3 pr-28 font-mono text-[13px] leading-5 whitespace-pre-wrap [overflow-wrap:anywhere] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{text}</pre>
      <Button type="button" variant="outline" size="xs" className="absolute top-2 right-2" onClick={() => copyText(text, copied)}><Copy />Sao chép</Button>
    </div>
  );
}
