import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RowSelectionState } from "@tanstack/react-table";
import { Ban, ChevronLeft, Eye, Files, Flag, History, LockOpen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, ErrorState, UserAvatar } from "@/components/common";
import { useConfirm } from "@/components/confirm";
import { DataTable } from "@/components/data-table";
import { api } from "@/lib/api";
import { ago, fullDate, num, size } from "@/lib/format";
import type { AdminPage, AdminUser, AuditEntry, Limits } from "@/lib/types";
import { SelectionBar } from "./AdminPages";
import { AuditList } from "./Audit";
import { pageColumns, REASONS, usePageModeration } from "./shared";
import { UserStatus } from "./Users";

type Detail = {
  user: Omit<AdminUser, "pages" | "bytes" | "open_reports">;
  pages: AdminPage[];
  reports: { id: number; page_id: string; page_name: string; reason: string; note: string | null; created_at: number; resolved_at: number | null; resolution: string | null }[];
  audit: AuditEntry[];
  today: number;
  limits: Limits;
};
const RESOLUTION: Record<string, string> = { "go-trang": "Đã gỡ trang", "khoa-tai-khoan": "Đã khoá tài khoản", "bo-qua": "Bỏ qua", "xoa-trang": "Trang đã bị xoá" };

export default function UserDetail({ viewOrigin }: { viewOrigin: string }) {
  const { id } = useParams();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const moderate = usePageModeration();
  const q = useQuery({ queryKey: ["admin", "user", id], queryFn: () => api<Detail>(`admin/users/${id}`) });
  const [sel, setSel] = useState<RowSelectionState>({});
  const columns = useMemo(() => pageColumns(viewOrigin, moderate, { owner: false }), [viewOrigin, moderate]);

  if (q.isError) return <ErrorState title="Không tải được tài khoản" error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <div className="space-y-4" aria-busy="true"><Skeleton className="h-16" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  const { user: u, pages, reports, audit, today, limits } = q.data;
  const bytes = pages.reduce((s, p) => s + p.size, 0);
  const open = reports.filter((r) => !r.resolved_at).length;
  const chosen = pages.filter((p) => sel[p.id]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin"] });

  const ban = async () => {
    const reason = await confirm({
      title: `Khoá tài khoản ${u.email}?`,
      description: "Người này bị đăng xuất ngay và không đăng nhập lại được. Mọi trang của họ hiện thông báo đã bị gỡ. Mở khoá được bất cứ lúc nào.",
      confirmLabel: "Khoá tài khoản", destructive: true, reason: { label: "Lý do (ghi vào nhật ký)", initial: "Vi phạm quy định sử dụng" },
    });
    if (reason === false) return;
    try { await api(`admin/users/${u.id}/ban`, { method: "POST", json: { reason } }); toast.success(`Đã khoá ${u.email}.`); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Chưa khoá được."); }
  };
  const unban = async () => {
    try { await api(`admin/users/${u.id}/unban`, { method: "POST", json: {} }); toast.success(`Đã mở khoá ${u.email}. Trang của họ hiện lại bình thường.`); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Chưa mở khoá được."); }
  };
  const wipe = async () => {
    const ok = await confirm({
      title: `Xoá hết ${pages.length} trang của ${u.email}?`,
      description: "Mọi trang và link của tài khoản này bị xoá vĩnh viễn. Tài khoản vẫn còn và vẫn đăng nhập được (trừ khi bạn khoá). Không hoàn tác được.",
      confirmLabel: `Xoá ${pages.length} trang`, destructive: true,
    });
    if (ok === false) return;
    try { const r = await api<{ deleted: number }>(`admin/users/${u.id}/delete-pages`, { method: "POST", json: {} }); toast.success(`Đã xoá ${r.deleted} trang.`); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Chưa xoá được."); }
  };

  const facts: [string, React.ReactNode][] = [
    ["Trang", <span className="tabular">{num(pages.length)}{limits.pages ? ` / ${limits.pages}` : ""}</span>],
    ["Dung lượng", <span className="grid gap-1.5"><span className="tabular">{size(bytes)} / {size(limits.bytes)}</span><Progress value={(bytes / limits.bytes) * 100} className="h-1.5" aria-label="Dung lượng đã dùng" /></span>],
    ["Tải lên hôm nay", <span className="tabular">{today}{limits.perDay ? ` / ${limits.perDay}` : ""}</span>],
    ["Đăng ký", <span title={fullDate(u.created_at)}>{ago(u.created_at)}</span>],
    ["Đăng nhập gần nhất", u.last_login_at ? <span title={fullDate(u.last_login_at)}>{ago(u.last_login_at)}</span> : "–"],
  ];

  return (
    <>
      <Link to="/quan-tri/tai-khoan" className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />Tài khoản</Link>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <UserAvatar name={u.name} email={u.email} picture={u.picture} className="size-12 text-lg" />
        <div className="mr-auto min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight"><span className="truncate">{u.name || u.email}</span><UserStatus u={u} /></h1>
          <p className="text-sm text-muted-foreground">{u.email}{u.banned_at ? ` · khoá ${ago(u.banned_at)}${u.ban_reason ? `: ${u.ban_reason}` : ""}` : ""}</p>
        </div>
        {u.role !== "owner" && (u.banned_at
          ? <Button variant="outline" onClick={unban}><LockOpen />Mở khoá</Button>
          : <Button variant="outline" className="text-destructive hover:bg-danger-soft hover:text-destructive" onClick={ban}><Ban />Khoá tài khoản</Button>)}
        {pages.length > 0 && <Button variant="outline" className="text-destructive hover:bg-danger-soft hover:text-destructive" onClick={wipe}><Trash2 />Xoá hết trang</Button>}
      </div>

      <Card className="mb-5 grid grid-cols-2 gap-x-6 gap-y-4 p-4 sm:grid-cols-3 lg:grid-cols-5">
        {facts.map(([k, v]) => <div key={k} className="min-w-0 text-sm"><p className="mb-1 text-xs text-muted-foreground">{k}</p>{v}</div>)}
      </Card>

      <Tabs defaultValue={open ? "reports" : "pages"}>
        <TabsList>
          <TabsTrigger value="pages"><Files />Trang ({pages.length})</TabsTrigger>
          <TabsTrigger value="reports"><Flag />Báo cáo ({reports.length}){open > 0 && <span className="ml-1 rounded-full bg-destructive px-1.5 text-[11px] text-destructive-foreground">{open} chờ</span>}</TabsTrigger>
          <TabsTrigger value="audit"><History />Nhật ký ({audit.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="pages">
          <Card className="gap-0 overflow-hidden py-0">
            {chosen.length > 0 && (
              <div className="border-b p-3">
                <SelectionBar count={chosen.length} onClear={() => setSel({})}>
                  <Button variant="ghost" size="xs" className="text-background hover:bg-background/15 hover:text-background" onClick={async () => { if (await moderate("unhide", chosen)) setSel({}); }}><Eye />Hiện lại</Button>
                  <Button variant="ghost" size="xs" className="text-background hover:bg-background/15 hover:text-background" onClick={async () => { if (await moderate("hide", chosen)) setSel({}); }}><Ban />Gỡ</Button>
                  <Button variant="destructive" size="xs" onClick={async () => { if (await moderate("delete", chosen)) setSel({}); }}><Trash2 />Xoá vĩnh viễn</Button>
                </SelectionBar>
              </div>
            )}
            <DataTable columns={columns} data={pages} getRowId={(p) => p.id} selection={sel} onSelectionChange={setSel} initialSort={[{ id: "created_at", desc: true }]}
              empty={<EmptyState icon={Files} title="Tài khoản này chưa có trang nào" />} />
          </Card>
        </TabsContent>
        <TabsContent value="reports">
          <Card className="gap-0 py-0">
            {!reports.length ? <EmptyState icon={Flag} title="Chưa ai báo trang nào của tài khoản này" /> : (
              <ul>{reports.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 border-b px-4 py-3 text-sm last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{REASONS[r.reason] || r.reason}</span>
                    <span className="text-muted-foreground"> · {r.page_name}</span>
                    {r.note && <span className="mt-1 block border-l-2 pl-2 text-[13px] whitespace-pre-wrap text-muted-foreground">{r.note}</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{ago(r.created_at)} · {r.resolved_at ? RESOLUTION[r.resolution || ""] || "Đã xử lý" : <span className="text-destructive">Chờ xử lý</span>}</span>
                </li>
              ))}</ul>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="audit"><AuditList entries={audit} /></TabsContent>
      </Tabs>
    </>
  );
}
