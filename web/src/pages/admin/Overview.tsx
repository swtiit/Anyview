import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChevronRight, Flag } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/common";
import { api } from "@/lib/api";
import { ago, num, size } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "./shared";
import { many, tr } from "@/lib/i18n";

type Stats = {
  totals: { users: number; banned: number; pages: number; bytes: number; history: number; hidden: number; open_reports: number; reported_pages: number; users_30d: number; pages_30d: number };
  quota: number;
  series: Record<"signups" | "pages" | "uploads", { day: string; n: number }[]>;
  recentUsers: { id: string; email: string; name: string | null; created_at: number; pages: number }[];
  recentReports: { page_id: string; page_name: string | null; owner_email: string | null; n: number; last_at: number }[];
};
const SERIES = {
  pages: { label: tr("Trang mới", "New pages"), title: tr("Trang mới mỗi ngày", "New pages per day") },
  uploads: { label: tr("Lượt tải lên", "Uploads"), title: tr("Lượt tải lên mỗi ngày (cả thay file)", "Uploads per day (replaced files included)") },
  signups: { label: tr("Tài khoản mới", "New accounts"), title: tr("Tài khoản mới mỗi ngày", "New accounts per day") },
} as const;

// Last 30 days in Vietnam time, zero-filled so quiet days still show as gaps.
function last30(rows: { day: string; n: number }[]) {
  const by = new Map(rows.map((r) => [r.day, r.n]));
  return Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.now() + 7 * 3600_000 - (29 - i) * 86400_000).toISOString().slice(0, 10);
    return { day: d, label: `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`, n: by.get(d) ?? 0 };
  });
}

function Stat({ to, label, value, sub, alert, children }: { to?: string; label: string; value: string; sub?: React.ReactNode; alert?: boolean; children?: React.ReactNode }) {
  const body = (
    <Card className={cn("h-full gap-2 py-4 transition-colors", to && "hover:border-muted-foreground/40", alert && "border-destructive/50")}>
      <CardContent className="px-4">
        <p className="flex items-center text-[13px] text-muted-foreground">{label}{to && <ChevronRight className="ml-auto size-4" />}</p>
        <p className={cn("mt-1 text-2xl font-semibold tabular", alert && "text-destructive")}>{value}</p>
        {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
        {children}
      </CardContent>
    </Card>
  );
  return to ? <Link to={to} className="block rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">{body}</Link> : body;
}

export default function Overview() {
  const q = useQuery({ queryKey: ["admin", "stats"], queryFn: () => api<Stats>("admin/stats") });
  const [series, setSeries] = useState<keyof typeof SERIES>("pages");
  const data = useMemo(() => (q.data ? last30(q.data.series[series]) : []), [q.data, series]);
  const chartConfig = { n: { label: SERIES[series].label, color: "var(--chart-1)" } } satisfies ChartConfig;

  if (q.isError) return <ErrorState title={tr("Không tải được số liệu", "Couldn't load the figures")} error={q.error} onRetry={() => q.refetch()} />;
  const t = q.data?.totals;
  const total30 = data.reduce((s, d) => s + d.n, 0);

  return (
    <>
      <PageHeader title={tr("Tổng quan", "Overview")} desc={tr("Số liệu toàn bộ Anyview, cập nhật mỗi lần mở trang.", "Figures for all of Anyview, refreshed each time you open this page.")} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!t ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[112px] rounded-xl" />) : (<>
          <Stat to="/quan-tri/bao-cao" label={tr("Báo cáo chờ xử lý", "Open reports")} value={num(t.open_reports)} alert={t.open_reports > 0}
            sub={t.open_reports ? tr(`về ${t.reported_pages} trang`, `about ${t.reported_pages} ${many(t.reported_pages, "page", "pages")}`) : tr("Không có gì cần xử lý", "Nothing to deal with")} />
          <Stat to="/quan-tri/tai-khoan" label={tr("Tài khoản", "Accounts")} value={num(t.users)} sub={tr(`+${num(t.users_30d)} trong 30 ngày${t.banned ? ` · ${t.banned} đã khoá` : ""}`, `+${num(t.users_30d)} in 30 days${t.banned ? tr(` · ${t.banned} đã khoá`, ` · ${t.banned} suspended`) : ""}`)} />
          <Stat to="/quan-tri/trang" label={tr("Trang", "Pages")} value={num(t.pages)} sub={tr(`+${num(t.pages_30d)} trong 30 ngày${t.hidden ? ` · ${t.hidden} đã gỡ` : ""}`, `+${num(t.pages_30d)} in 30 days${t.hidden ? tr(` · ${t.hidden} đã gỡ`, ` · ${t.hidden} taken down`) : ""}`)} />
          <Stat label={tr("Dung lượng", "Storage")} value={size(t.bytes)} sub={tr(`${((t.bytes / q.data!.quota) * 100).toFixed(t.bytes / q.data!.quota < 0.01 ? 2 : 1)}% của ${size(q.data!.quota)}${t.history ? ` · thêm ${size(t.history)} bản trước` : ""}`, `${((t.bytes / q.data!.quota) * 100).toFixed(t.bytes / q.data!.quota < 0.01 ? 2 : 1)}% of ${size(q.data!.quota)}${t.history ? tr(` · thêm ${size(t.history)} bản trước`, ` · plus ${size(t.history)} of earlier versions`) : ""}`)}>
            <Progress value={(t.bytes / q.data!.quota) * 100} className="mt-2 h-1.5" aria-label={tr("Dung lượng đã dùng", "Storage used")} />
          </Stat>
        </>)}
      </div>

      <Card className="mt-4 gap-3">
        <CardHeader className="flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <CardTitle className="text-[15px]">{SERIES[series].title}</CardTitle>
            <p className="text-[13px] text-muted-foreground tabular">{num(total30)}{tr(" trong 30 ngày qua", " in the last 30 days")}</p>
          </div>
          <div className="flex rounded-md border p-0.5" role="group" aria-label={tr("Chọn số liệu", "Choose a figure")}>
            {(Object.keys(SERIES) as (keyof typeof SERIES)[]).map((k) => (
              <button key={k} aria-pressed={series === k} onClick={() => setSeries(k)}
                className={cn("rounded px-2.5 py-1 text-xs text-muted-foreground", series === k && "bg-foreground text-background")}>{SERIES[k].label}</button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {!q.data ? <Skeleton className="h-56" /> : (
            <ChartContainer config={chartConfig} className="h-56 w-full">
              <BarChart data={data} margin={{ left: -16, right: 4 }}>
                <CartesianGrid vertical={false} strokeOpacity={0.5} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} interval={4} fontSize={11} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} fontSize={11} />
                <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent labelFormatter={(_, p) => p?.[0]?.payload?.day.split("-").reverse().join("/")} />} />
                <Bar dataKey="n" fill="var(--color-n)" radius={[2, 2, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="gap-0 py-0">
          <CardHeader className="flex items-center border-b py-3"><CardTitle className="text-[15px]">{tr("Trang bị báo gần đây", "Recently reported pages")}</CardTitle><Link to="/quan-tri/bao-cao" className="ml-auto text-[13px] text-muted-foreground hover:text-foreground">{tr("Xem tất cả", "Show all")}</Link></CardHeader>
          {!q.data ? <div className="p-4"><Skeleton className="h-24" /></div> : !q.data.recentReports.length ? <EmptyState icon={Flag} title={tr("Không có báo cáo nào", "No reports")}>{tr("Khi người xem bấm “Báo vi phạm”, trang đó sẽ hiện ở đây.", "When a viewer presses “Report abuse”, the page appears here.")}</EmptyState> : (
            <ul>{q.data.recentReports.map((r) => (
              <li key={r.page_id} className="flex items-center gap-3 border-b px-4 py-2.5 text-sm last:border-0">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.page_name || r.page_id}</span><span className="text-xs text-muted-foreground">{r.owner_email} · {ago(r.last_at)}</span></span>
                <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs text-destructive tabular">{r.n}{tr(" báo cáo", ` ${many(r.n, "report", "reports")}`)}</span>
              </li>
            ))}</ul>
          )}
        </Card>
        <Card className="gap-0 py-0">
          <CardHeader className="flex items-center border-b py-3"><CardTitle className="text-[15px]">{tr("Tài khoản mới", "New accounts")}</CardTitle><Link to="/quan-tri/tai-khoan" className="ml-auto text-[13px] text-muted-foreground hover:text-foreground">{tr("Xem tất cả", "Show all")}</Link></CardHeader>
          {!q.data ? <div className="p-4"><Skeleton className="h-24" /></div> : (
            <ul>{q.data.recentUsers.map((u) => (
              <li key={u.id}>
                <Link to={`/quan-tri/tai-khoan/${u.id}`} className="flex items-center gap-3 border-b px-4 py-2.5 text-sm last:border-0 hover:bg-accent">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{u.email}</span><span className="text-xs text-muted-foreground">{tr("Đăng ký ", "Signed up ")}{ago(u.created_at)}</span></span>
                  <span className="text-xs text-muted-foreground tabular">{u.pages}{tr(" trang", ` ${many(u.pages, "page", "pages")}`)}</span>
                </Link>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
