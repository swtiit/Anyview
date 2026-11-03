import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { RowSelectionState } from "@tanstack/react-table";
import { Ban, Eye, Files, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorState, RowsSkeleton } from "@/components/common";
import { DataTable } from "@/components/data-table";
import { api } from "@/lib/api";
import { isExpired, num, size } from "@/lib/format";
import type { AdminPage } from "@/lib/types";
import { PageHeader, pageColumns, usePageModeration } from "./shared";

type Filter = "all" | "reported" | "hidden" | "pass" | "expired";
const FILTERS: Record<Filter, [string, (p: AdminPage) => boolean]> = {
  all: ["Tất cả", () => true],
  reported: ["Bị báo cáo", (p) => p.open_reports > 0],
  hidden: ["Đã gỡ", (p) => !!p.hidden_at],
  pass: ["Có mật khẩu", (p) => !!p.has_pass],
  expired: ["Hết hạn", (p) => isExpired(p.expires_at)],
};

// Bulk actions sit on top of the table and only appear once something is ticked.
export function SelectionBar({ count, onClear, children }: { count: number; onClear: () => void; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md bg-foreground px-2 py-1.5 text-background">
      <Button variant="ghost" size="icon-xs" aria-label="Bỏ chọn" className="text-background hover:bg-background/15 hover:text-background" onClick={onClear}><X /></Button>
      <span className="mr-auto text-[13px] font-medium tabular">Đã chọn {count}</span>
      {children}
    </div>
  );
}

export default function AdminPages({ viewOrigin }: { viewOrigin: string }) {
  const q = useQuery({ queryKey: ["admin", "pages"], queryFn: () => api<{ pages: AdminPage[] }>("admin/pages").then((r) => r.pages) });
  const moderate = usePageModeration();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<RowSelectionState>({});
  const columns = useMemo(() => pageColumns(viewOrigin, moderate), [viewOrigin, moderate]);
  const all = q.data ?? [];
  const rows = useMemo(() => {
    const t = search.trim().toLowerCase();
    return all.filter((p) => FILTERS[filter][1](p) && (!t || `${p.name} ${p.id} ${p.owner_email} ${p.file}`.toLowerCase().includes(t)));
  }, [all, search, filter]);
  const chosen = all.filter((p) => sel[p.id]);
  const act = async (a: "hide" | "unhide" | "delete") => { if (await moderate(a, chosen)) setSel({}); };

  return (
    <>
      <PageHeader title="Trang" desc={q.data ? `${num(all.length)} trang · ${size(all.reduce((s, p) => s + p.size, 0))}` : "Mọi trang của mọi tài khoản."} />
      <Card className="gap-0 overflow-hidden py-0">
        <div className="border-b p-3">
          {chosen.length ? (
            <SelectionBar count={chosen.length} onClear={() => setSel({})}>
              <Button variant="ghost" size="xs" className="text-background hover:bg-background/15 hover:text-background" onClick={() => act("unhide")}><Eye />Hiện lại</Button>
              <Button variant="ghost" size="xs" className="text-background hover:bg-background/15 hover:text-background" onClick={() => act("hide")}><Ban />Gỡ</Button>
              <Button variant="destructive" size="xs" onClick={() => act("delete")}><Trash2 />Xoá vĩnh viễn</Button>
            </SelectionBar>
          ) : (
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-56 flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                <Input type="search" aria-label="Tìm trang" placeholder="Tìm theo tên trang, mã, email chủ trang" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
                <SelectTrigger className="w-40" aria-label="Lọc"><SelectValue /></SelectTrigger>
                <SelectContent>{(Object.keys(FILTERS) as Filter[]).map((k) => <SelectItem key={k} value={k}>{FILTERS[k][0]} ({all.filter(FILTERS[k][1]).length})</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </div>
        {q.isPending ? <RowsSkeleton /> : q.isError ? <ErrorState title="Không tải được danh sách trang" error={q.error} onRetry={() => q.refetch()} /> : (
          <DataTable columns={columns} data={rows} getRowId={(p) => p.id} selection={sel} onSelectionChange={setSel} initialSort={[{ id: "created_at", desc: true }]}
            empty={all.length
              ? <EmptyState icon={Search} title="Không có trang nào khớp" action={<Button variant="outline" onClick={() => { setSearch(""); setFilter("all"); }}>Xem tất cả</Button>} />
              : <EmptyState icon={Files} title="Chưa có trang nào">Khi có người tải trang lên, trang sẽ hiện ở đây.</EmptyState>} />
        )}
      </Card>
    </>
  );
}
