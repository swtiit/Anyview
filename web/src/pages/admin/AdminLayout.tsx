import { useQuery } from "@tanstack/react-query";
import { NavLink, Outlet } from "react-router";
import { ArrowLeft, Flag, Files, History, LayoutDashboard, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/AccountMenu";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Brand } from "../SignIn";

type Stats = { totals: { open_reports: number; reported_pages: number; pages: number; users: number } };

export default function AdminLayout({ me }: { me: Me }) {
  // The overview numbers double as the nav counters, so they are fetched here once for both.
  const stats = useQuery({ queryKey: ["admin", "stats"], queryFn: () => api<Stats>("admin/stats") });
  const t = stats.data?.totals;
  const nav = [
    { to: "/quan-tri", end: true, icon: LayoutDashboard, label: "Tổng quan" },
    { to: "/quan-tri/bao-cao", icon: Flag, label: "Báo cáo", count: t?.reported_pages, alert: true },
    { to: "/quan-tri/trang", icon: Files, label: "Trang", count: t?.pages },
    { to: "/quan-tri/tai-khoan", icon: Users, label: "Tài khoản", count: t?.users },
    { to: "/quan-tri/nhat-ky", icon: History, label: "Nhật ký" },
  ];
  return (
    <div className="grid h-full grid-rows-[52px_1fr]">
      <header className="flex items-center gap-2 border-b bg-card pr-3 pl-4">
        <Brand />
        <span className="hidden text-sm text-muted-foreground sm:inline">/ Quản trị</span>
        <Button asChild variant="ghost" size="sm" className="ml-auto"><NavLink to="/" aria-label="Trang của tôi"><ArrowLeft /><span className="hidden sm:inline">Trang của tôi</span></NavLink></Button>
        <AccountMenu me={me} usage={me.usage} />
      </header>
      <div className="grid min-h-0 grid-rows-[auto_1fr] md:grid-cols-[208px_1fr] md:grid-rows-1">
        <nav aria-label="Quản trị" className="flex gap-1 overflow-x-auto border-b bg-sidebar p-2 md:flex-col md:overflow-visible md:border-r md:border-b-0 md:p-3">
          {nav.map(({ to, end, icon: Icon, label, count, alert }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => cn("flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground", isActive && "bg-accent font-medium text-foreground")}>
              <Icon className="size-4" />{label}
              {count != null && count > 0 && (
                <span className={cn("ml-auto rounded-full px-1.5 text-xs tabular", alert ? "bg-destructive text-white" : "text-muted-foreground")}>{count}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <main className="min-h-0 overflow-y-auto">
          <div className="mx-auto max-w-6xl px-4 py-6 md:px-8"><Outlet /></div>
        </main>
      </div>
    </div>
  );
}
