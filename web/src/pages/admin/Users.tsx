import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Search, Users as UsersIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorState, RowsSkeleton, UserAvatar } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { api } from "@/lib/api";
import { ago, fullDate, num, size } from "@/lib/format";
import type { AdminUser } from "@/lib/types";
import { PageHeader } from "./shared";
import { many, tr } from "@/lib/i18n";

const PER_USER = 100 * 1024 * 1024;
type Filter = "all" | "reported" | "banned" | "near";
const FILTERS: Record<Filter, [string, (u: AdminUser) => boolean]> = {
  all: [tr("Tất cả", "All"), () => true],
  reported: [tr("Có báo cáo", "Reported"), (u) => u.open_reports > 0],
  banned: [tr("Đã khoá", "Suspended"), (u) => !!u.banned_at],
  near: [tr("Gần hết dung lượng", "Almost out of storage"), (u) => u.role !== "owner" && u.bytes >= PER_USER * 0.8],
};

export function UserStatus({ u }: { u: Pick<AdminUser, "role" | "banned_at" | "ban_reason"> }) {
  if (u.role === "owner") return <Badge variant="secondary">{tr("Chủ", "Owner")}</Badge>;
  if (u.banned_at) return <Badge className="bg-danger-soft text-destructive" title={u.ban_reason || undefined}>{tr("Đã khoá", "Suspended")}</Badge>;
  return <Badge variant="outline" className="text-muted-foreground">{tr("Đang hoạt động", "Active")}</Badge>;
}

const columns: ColumnDef<AdminUser, any>[] = [
  {
    accessorKey: "email",
    header: tr("Tài khoản", "Account"),
    cell: ({ row: { original: u } }) => (
      <div className="flex min-w-0 items-center gap-3">
        <UserAvatar name={u.name} email={u.email} picture={u.picture} />
        <span className="min-w-0"><span className="block truncate font-medium">{u.email}</span>{u.name && <span className="block truncate text-xs text-muted-foreground">{u.name}</span>}</span>
      </div>
    ),
  },
  { accessorKey: "pages", header: tr("Trang", "Pages"), cell: ({ getValue }) => <span className="tabular">{num(getValue())}</span>, meta: { className: "text-right" } },
  {
    accessorKey: "bytes",
    header: tr("Dung lượng", "Storage"),
    meta: { className: "text-right" },
    cell: ({ row: { original: u } }) => (
      <span className="tabular">{size(u.bytes)}{u.role !== "owner" && <span className="ml-1 text-xs text-muted-foreground">/ {Math.round((u.bytes / PER_USER) * 100)}%</span>}</span>
    ),
  },
  { accessorKey: "open_reports", header: tr("Báo cáo", "Reports"), meta: { className: "text-right" }, cell: ({ getValue }) => getValue() ? <span className="text-destructive tabular">{getValue()}</span> : <span className="text-muted-foreground">0</span> },
  { accessorKey: "created_at", header: tr("Đăng ký", "Signed up"), cell: ({ getValue }) => <span title={fullDate(getValue())} className="text-muted-foreground">{ago(getValue())}</span> },
  { accessorKey: "last_login_at", header: tr("Đăng nhập gần nhất", "Last sign-in"), cell: ({ getValue }) => getValue() ? <span title={fullDate(getValue())} className="text-muted-foreground">{ago(getValue())}</span> : "–" },
  { id: "status", header: tr("Trạng thái", "Status"), enableSorting: false, cell: ({ row }) => <UserStatus u={row.original} /> },
];

export default function Users() {
  const q = useQuery({ queryKey: ["admin", "users"], queryFn: () => api<{ users: AdminUser[] }>("admin/users").then((r) => r.users) });
  const nav = useNavigate();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const all = q.data ?? [];
  const rows = useMemo(() => {
    const t = search.trim().toLowerCase();
    return all.filter((u) => FILTERS[filter][1](u) && (!t || `${u.email} ${u.name ?? ""}`.toLowerCase().includes(t)));
  }, [all, search, filter]);

  return (
    <>
      <PageHeader title={tr("Tài khoản", "Accounts")} desc={q.data ? tr(`${num(all.length)} tài khoản · bấm vào một dòng để xem chi tiết`, `${num(all.length)} ${many(all.length, "account", "accounts")} · click a row for details`) : tr("Mọi người đã đăng nhập bằng Google.", "Everyone who has signed in with Google.")} />
      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-wrap gap-2 border-b p-3">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input type="search" aria-label={tr("Tìm tài khoản", "Search accounts")} placeholder={tr("Tìm theo email hoặc tên", "Search by email or name")} className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
            <SelectTrigger className="w-48" aria-label={tr("Lọc", "Filter")}><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(FILTERS) as Filter[]).map((k) => <SelectItem key={k} value={k}>{FILTERS[k][0]} ({all.filter(FILTERS[k][1]).length})</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {q.isPending ? <RowsSkeleton /> : q.isError ? <ErrorState title={tr("Không tải được danh sách tài khoản", "Couldn't load the accounts")} error={q.error} onRetry={() => q.refetch()} /> : (
          <DataTable columns={columns} data={rows} getRowId={(u) => u.id} onRowClick={(u) => nav(`/quan-tri/tai-khoan/${u.id}`)} initialSort={[{ id: "created_at", desc: true }]}
            empty={all.length
              ? <EmptyState icon={Search} title={tr("Không có tài khoản nào khớp", "No matching accounts")} action={<Button variant="outline" onClick={() => { setSearch(""); setFilter("all"); }}>{tr("Xem tất cả", "Show all")}</Button>} />
              : <EmptyState icon={UsersIcon} title={tr("Chưa có tài khoản nào", "No accounts yet")}>{tr("Tài khoản được tạo khi có người đăng nhập bằng Google lần đầu.", "An account is created when someone first signs in with Google.")}</EmptyState>} />
        )}
      </Card>
    </>
  );
}
