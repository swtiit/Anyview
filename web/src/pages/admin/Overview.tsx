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

type Stats = {
  totals: { users: number; banned: number; pages: number; bytes: number; history: number; hidden: number; open_reports: number; reported_pages: number; users_30d: number; pages_30d: number };
  quota: number;
  series: Record<"signups" | "pages" | "uploads", { day: string; n: number }[]>;
  recentUsers: { id: string; email: string; name: string | null; created_at: number; pages: number }[];
  recentReports: { page_id: string; page_name: string | null; owner_email: string | null; n: number; last_at: number }[];
};
const SERIES = {
  pages: { label: "Trang mới", title: "Trang mới mỗi ngày" },
  uploads: { label: "Lượt tải lên", title: "Lượt tải lên mỗi ngày (cả thay file)" },
  signups: { label: "Tài khoản mới", title: "Tài khoản mới mỗi ngày" },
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

  if (q.isError) return <ErrorState title="Không tải được số liệu" error={q.error} onRetry={() => q.refetch()} />;
  const t = q.data?.totals;
  const total30 = data.reduce((s, d) => s + d.n, 0);

  return (
    <>
      <PageHeader title="Tổng quan" desc="Số liệu toàn bộ Anyview, cập nhật mỗi lần mở trang." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!t ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[112px] rounded-xl" />) : (<>
          <Stat to="/quan-tri/bao-cao" label="Báo cáo chờ xử lý" value={num(t.open_reports)} alert={t.open_reports > 0}
            sub={t.open_reports ? `về ${t.reported_pages} trang` : "Không có gì cần xử lý"} />
          <Stat to="/quan-tri/tai-khoan" label="Tài khoản" value={num(t.users)} sub={`+${num(t.users_30d)} trong 30 ngày${t.banned ? ` · ${t.banned} đã khoá` : ""}`} />
          <Stat to="/quan-tri/trang" label="Trang" value={num(t.pages)} sub={`+${num(t.pages_30d)} trong 30 ngày${t.hidden ? ` · ${t.hidden} đã gỡ` : ""}`} />
          <Stat label="Dung lượng" value={size(t.bytes)} sub={`${((t.bytes / q.data!.quota) * 100).toFixed(t.bytes / q.data!.quota < 0.01 ? 2 : 1)}% của ${size(q.data!.quota)}${t.history ? ` · thêm ${size(t.history)} bản trước` : ""}`}>
            <Progress value={(t.bytes / q.data!.quota) * 100} className="mt-2 h-1.5" aria-label="Dung lượng đã dùng" />
          </Stat>
        </>)}
      </div>

      <Card className="mt-4 gap-3">
        <CardHeader className="flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <CardTitle className="text-[15px]">{SERIES[series].title}</CardTitle>
            <p className="text-[13px] text-muted-foreground tabular">{num(total30)} trong 30 ngày qua</p>
          </div>
          <div className="flex rounded-md border p-0.5" role="group" aria-label="Chọn số liệu">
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
          <CardHeader className="flex items-center border-b py-3"><CardTitle className="text-[15px]">Trang bị báo gần đây</CardTitle><Link to="/quan-tri/bao-cao" className="ml-auto text-[13px] text-muted-foreground hover:text-foreground">Xem tất cả</Link></CardHeader>
          {!q.data ? <div className="p-4"><Skeleton className="h-24" /></div> : !q.data.recentReports.length ? <EmptyState icon={Flag} title="Không có báo cáo nào">Khi người xem bấm “Báo vi phạm”, trang đó sẽ hiện ở đây.</EmptyState> : (
            <ul>{q.data.recentReports.map((r) => (
              <li key={r.page_id} className="flex items-center gap-3 border-b px-4 py-2.5 text-sm last:border-0">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.page_name || r.page_id}</span><span className="text-xs text-muted-foreground">{r.owner_email} · {ago(r.last_at)}</span></span>
                <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs text-destructive tabular">{r.n} báo cáo</span>
              </li>
            ))}</ul>
          )}
        </Card>
        <Card className="gap-0 py-0">
          <CardHeader className="flex items-center border-b py-3"><CardTitle className="text-[15px]">Tài khoản mới</CardTitle><Link to="/quan-tri/tai-khoan" className="ml-auto text-[13px] text-muted-foreground hover:text-foreground">Xem tất cả</Link></CardHeader>
          {!q.data ? <div className="p-4"><Skeleton className="h-24" /></div> : (
            <ul>{q.data.recentUsers.map((u) => (
              <li key={u.id}>
                <Link to={`/quan-tri/tai-khoan/${u.id}`} className="flex items-center gap-3 border-b px-4 py-2.5 text-sm last:border-0 hover:bg-accent">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{u.email}</span><span className="text-xs text-muted-foreground">Đăng ký {ago(u.created_at)}</span></span>
                  <span className="text-xs text-muted-foreground tabular">{u.pages} trang</span>
                </Link>
              </li>
            ))}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
