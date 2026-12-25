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
import { many, tr } from "@/lib/i18n";

type Detail = {
  user: Omit<AdminUser, "pages" | "bytes" | "open_reports">;
  pages: AdminPage[];
  reports: { id: number; page_id: string; page_name: string; reason: string; note: string | null; created_at: number; resolved_at: number | null; resolution: string | null }[];
  audit: AuditEntry[];
  today: number;
  limits: Limits;
};
const RESOLUTION: Record<string, string> = { "go-trang": tr("Đã gỡ trang", "Page taken down"), "khoa-tai-khoan": tr("Đã khoá tài khoản", "Account suspended"), "bo-qua": tr("Bỏ qua", "Dismissed"), "xoa-trang": tr("Trang đã bị xoá", "Page deleted") };

export default function UserDetail({ viewOrigin }: { viewOrigin: string }) {
  const { id } = useParams();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const moderate = usePageModeration();
  const q = useQuery({ queryKey: ["admin", "user", id], queryFn: () => api<Detail>(`admin/users/${id}`) });
  const [sel, setSel] = useState<RowSelectionState>({});
  const columns = useMemo(() => pageColumns(viewOrigin, moderate, { owner: false }), [viewOrigin, moderate]);

  if (q.isError) return <ErrorState title={tr("Không tải được tài khoản", "Couldn't load the account")} error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <div className="space-y-4" aria-busy="true"><Skeleton className="h-16" /><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  const { user: u, pages, reports, audit, today, limits } = q.data;
  const bytes = pages.reduce((s, p) => s + p.size, 0);
  const open = reports.filter((r) => !r.resolved_at).length;
  const chosen = pages.filter((p) => sel[p.id]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin"] });

  const ban = async () => {
    const reason = await confirm({
      title: tr(`Khoá tài khoản ${u.email}?`, `Suspend ${u.email}?`),
      description: tr("Người này bị đăng xuất ngay và không đăng nhập lại được. Mọi trang của họ hiện thông báo đã bị gỡ. Mở khoá được bất cứ lúc nào.", "This person is signed out at once and can't sign in again. All their pages show as taken down. You can reinstate them at any time."),
      confirmLabel: tr("Khoá tài khoản", "Suspend account"), destructive: true, reason: { label: tr("Lý do (ghi vào nhật ký)", "Reason (goes into the activity log)"), initial: tr("Vi phạm quy định sử dụng", "Broke the terms of use") },
    });
    if (reason === false) return;
    try { await api(`admin/users/${u.id}/ban`, { method: "POST", json: { reason } }); toast.success(tr(`Đã khoá ${u.email}.`, `Suspended ${u.email}.`)); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : tr("Chưa khoá được.", "Couldn't suspend the account.")); }
  };
  const unban = async () => {
    try { await api(`admin/users/${u.id}/unban`, { method: "POST", json: {} }); toast.success(tr(`Đã mở khoá ${u.email}. Trang của họ hiện lại bình thường.`, `Reinstated ${u.email}. Their pages are visible again.`)); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : tr("Chưa mở khoá được.", "Couldn't reinstate the account.")); }
  };
  const wipe = async () => {
    const ok = await confirm({
      title: tr(`Xoá hết ${pages.length} trang của ${u.email}?`, `Delete all ${pages.length} ${many(pages.length, "page", "pages")} of ${u.email}?`),
      description: tr("Mọi trang và link của tài khoản này bị xoá vĩnh viễn. Tài khoản vẫn còn và vẫn đăng nhập được (trừ khi bạn khoá). Không hoàn tác được.", "Every page and link of this account is deleted for good. The account stays and can still sign in (unless you suspend it). This can't be undone."),
      confirmLabel: tr(`Xoá ${pages.length} trang`, `Delete ${pages.length} ${many(pages.length, "page", "pages")}`), destructive: true,
    });
    if (ok === false) return;
    try { const r = await api<{ deleted: number }>(`admin/users/${u.id}/delete-pages`, { method: "POST", json: {} }); toast.success(tr(`Đã xoá ${r.deleted} trang.`, `Deleted ${r.deleted} ${many(r.deleted, "page", "pages")}.`)); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : tr("Chưa xoá được.", "Couldn't delete.")); }
  };

  const facts: [string, React.ReactNode][] = [
    [tr("Trang", "Pages"), <span className="tabular">{num(pages.length)}{limits.pages ? ` / ${limits.pages}` : ""}</span>],
    [tr("Dung lượng", "Storage"), <span className="grid gap-1.5"><span className="tabular">{size(bytes)} / {size(limits.bytes)}</span><Progress value={(bytes / limits.bytes) * 100} className="h-1.5" aria-label={tr("Dung lượng đã dùng", "Storage used")} /></span>],
    [tr("Tải lên hôm nay", "Uploads today"), <span className="tabular">{today}{limits.perDay ? ` / ${limits.perDay}` : ""}</span>],
    [tr("Đăng ký", "Signed up"), <span title={fullDate(u.created_at)}>{ago(u.created_at)}</span>],
    [tr("Đăng nhập gần nhất", "Last sign-in"), u.last_login_at ? <span title={fullDate(u.last_login_at)}>{ago(u.last_login_at)}</span> : "–"],
  ];

  return (
    <>
      <Link to="/quan-tri/tai-khoan" className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{tr("Tài khoản", "Accounts")}</Link>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <UserAvatar name={u.name} email={u.email} picture={u.picture} className="size-12 text-lg" />
        <div className="mr-auto min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight"><span className="truncate">{u.name || u.email}</span><UserStatus u={u} /></h1>
          <p className="text-sm text-muted-foreground">{u.email}{u.banned_at ? tr(` · khoá ${ago(u.banned_at)}${u.ban_reason ? `: ${u.ban_reason}` : ""}`, ` · suspended ${ago(u.banned_at)}${u.ban_reason ? `: ${u.ban_reason}` : ""}`) : ""}</p>
        </div>
        {u.role !== "owner" && (u.banned_at
          ? <Button variant="outline" onClick={unban}><LockOpen />{tr("Mở khoá", "Reinstate")}</Button>
          : <Button variant="outline" className="text-destructive hover:bg-danger-soft hover:text-destructive" onClick={ban}><Ban />{tr("Khoá tài khoản", "Suspend account")}</Button>)}
        {pages.length > 0 && <Button variant="outline" className="text-destructive hover:bg-danger-soft hover:text-destructive" onClick={wipe}><Trash2 />{tr("Xoá hết trang", "Delete all pages")}</Button>}
      </div>

      <Card className="mb-5 grid grid-cols-2 gap-x-6 gap-y-4 p-4 sm:grid-cols-3 lg:grid-cols-5">
        {facts.map(([k, v]) => <div key={k} className="min-w-0 text-sm"><p className="mb-1 text-xs text-muted-foreground">{k}</p>{v}</div>)}
      </Card>

      <Tabs defaultValue={open ? "reports" : "pages"}>
        <TabsList>
          <TabsTrigger value="pages"><Files />{tr("Trang (", "Pages (")}{pages.length})</TabsTrigger>
          <TabsTrigger value="reports"><Flag />{tr("Báo cáo (", "Reports (")}{reports.length}){open > 0 && <span className="ml-1 rounded-full bg-destructive px-1.5 text-[11px] text-destructive-foreground">{open}{tr(" chờ", " open")}</span>}</TabsTrigger>
          <TabsTrigger value="audit"><History />{tr("Nhật ký (", "Activity (")}{audit.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="pages">
          <Card className="gap-0 overflow-hidden py-0">
            {chosen.length > 0 && (
              <div className="border-b p-3">
                <SelectionBar count={chosen.length} onClear={() => setSel({})}>
                  <Button variant="ghost" size="xs" className="text-background hover:bg-background/15 hover:text-background" onClick={async () => { if (await moderate("unhide", chosen)) setSel({}); }}><Eye />{tr("Hiện lại", "Put back")}</Button>
                  <Button variant="ghost" size="xs" className="text-background hover:bg-background/15 hover:text-background" onClick={async () => { if (await moderate("hide", chosen)) setSel({}); }}><Ban />{tr("Gỡ", "Take down")}</Button>
                  <Button variant="destructive" size="xs" onClick={async () => { if (await moderate("delete", chosen)) setSel({}); }}><Trash2 />{tr("Xoá vĩnh viễn", "Delete forever")}</Button>
                </SelectionBar>
              </div>
            )}
            <DataTable columns={columns} data={pages} getRowId={(p) => p.id} selection={sel} onSelectionChange={setSel} initialSort={[{ id: "created_at", desc: true }]}
              empty={<EmptyState icon={Files} title={tr("Tài khoản này chưa có trang nào", "This account has no pages yet")} />} />
          </Card>
        </TabsContent>
        <TabsContent value="reports">
          <Card className="gap-0 py-0">
            {!reports.length ? <EmptyState icon={Flag} title={tr("Chưa ai báo trang nào của tài khoản này", "Nobody has reported a page of this account")} /> : (
              <ul>{reports.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 border-b px-4 py-3 text-sm last:border-0">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{REASONS[r.reason] || r.reason}</span>
                    <span className="text-muted-foreground"> · {r.page_name}</span>
                    {r.note && <span className="mt-1 block border-l-2 pl-2 text-[13px] whitespace-pre-wrap text-muted-foreground">{r.note}</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{ago(r.created_at)} · {r.resolved_at ? RESOLUTION[r.resolution || ""] || tr("Đã xử lý", "Handled") : <span className="text-destructive">{tr("Chờ xử lý", "Open")}</span>}</span>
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
