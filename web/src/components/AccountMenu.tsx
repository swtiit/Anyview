import { Link } from "react-router";
import { ChevronDown, FileText, Home, LogOut, MonitorX, Plug } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/common";
import { useConfirm } from "@/components/confirm";
import { api } from "@/lib/api";
import { num, size } from "@/lib/format";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";

function Meter({ label, n, max, fmt = num }: { label: string; n: number; max: number | null; fmt?: (x: number) => string }) {
  const pct = max ? Math.min(100, (n / max) * 100) : 0;
  return (
    <div className="grid gap-1 text-[13px]">
      <div className="flex justify-between text-muted-foreground"><span>{label}</span><span className="tabular">{fmt(n)}{max ? ` / ${fmt(max)}` : ""}</span></div>
      {max ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div className={cn("h-full rounded-full", pct >= 100 ? "bg-destructive" : pct >= 80 ? "bg-warn" : "bg-muted-foreground")} style={{ width: `${Math.max(pct, n ? 2 : 0)}%` }} />
        </div>
      ) : null}
    </div>
  );
}

// Account, quota and sign-out in one place; the quota bars turn amber at 80% and red when full.
export function AccountMenu({ me, usage }: { me: Me; usage: { bytes: number; pages: number; today: number } }) {
  const confirm = useConfirm();
  const u = me.user;
  const logout = async () => {
    try { await api("logout", { method: "POST" }); location.assign("/"); } // a full load, so nothing of this account stays in memory
    catch (e) { toast.error(e instanceof Error ? e.message : "Chưa đăng xuất được. Thử lại sau."); }
  };
  const logoutAll = async () => {
    if ((await confirm({ title: "Đăng xuất khỏi mọi thiết bị?", description: "Mọi trình duyệt đang đăng nhập tài khoản này, kể cả trình duyệt này, sẽ phải đăng nhập lại. Link đã gửi và khoá API vẫn dùng được.", confirmLabel: "Đăng xuất tất cả" })) === false) return;
    try { await api("logout-all", { method: "POST" }); location.assign("/"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Chưa đăng xuất được. Thử lại sau."); }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 gap-1 px-1.5" aria-label="Tài khoản và hạn mức">
          <UserAvatar name={u.name} email={u.email} picture={u.picture} className="size-7" /><ChevronDown className="size-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="flex items-center gap-3 py-2 font-normal">
          <UserAvatar name={u.name} email={u.email} picture={u.picture} className="size-9" />
          <span className="min-w-0"><span className="block truncate font-semibold">{u.name || "Tài khoản"}</span><span className="block truncate text-[13px] text-muted-foreground">{u.email}</span></span>
        </DropdownMenuLabel>
        <div className="grid gap-3 px-2 pt-1 pb-3">
          <Meter label="Dung lượng" n={usage.bytes} max={me.limits.bytes} fmt={size} />
          <Meter label="Số trang" n={usage.pages} max={me.limits.pages} />
          <Meter label="Tải lên hôm nay" n={usage.today} max={me.limits.perDay} />
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/ket-noi"><Plug />Kết nối AI và API</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/gioi-thieu"><Home />Trang giới thiệu</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><a href="/quy-dinh.html"><FileText />Quy định sử dụng</a></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={logout}><LogOut />Đăng xuất</DropdownMenuItem>
        <DropdownMenuItem onSelect={logoutAll}><MonitorX />Đăng xuất mọi thiết bị</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
