import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CircleCheck, ExternalLink, UserX } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorState, RowsSkeleton } from "@/components/common";
import { useConfirm } from "@/components/confirm";
import { api } from "@/lib/api";
import { ago, fullDate } from "@/lib/format";
import type { Me, Report } from "@/lib/types";
import { PageHeader, REASONS, usePageModeration } from "./shared";
import { many, tr } from "@/lib/i18n";

// One card per reported page: several reports about the same page are one decision.
export default function Reports() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const moderate = usePageModeration();
  const viewOrigin = qc.getQueryData<Me>(["me"])?.viewOrigin ?? "";
  const q = useQuery({ queryKey: ["admin", "reports"], queryFn: () => api<{ reports: Report[] }>("admin/reports").then((r) => r.reports) });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["admin"] }); qc.invalidateQueries({ queryKey: ["me"] }); };

  const groups = new Map<string, Report[]>();
  for (const r of q.data ?? []) groups.set(r.page_id, [...(groups.get(r.page_id) ?? []), r]);

  const resolve = async (r: Report, resolution: string) => api(`admin/reports/${r.id}/resolve`, { method: "POST", json: { resolution } });
  const hide = async (r: Report) => {
    if (await moderate("hide", [{ id: r.page_id, name: r.page_name || r.page_id, owner_email: r.user_email || "" }])) refresh();
  };
  const ban = async (r: Report) => {
    const reason = await confirm({
      title: tr(`Gỡ trang và khoá ${r.user_email}?`, `Take down the page and suspend ${r.user_email}?`),
      description: tr("Trang bị gỡ, người này bị đăng xuất ngay và không đăng nhập lại được. Mọi trang khác của họ cũng hiện thông báo đã bị gỡ. Mở khoá được ở mục Tài khoản.", "The page is taken down, and this person is signed out at once and can't sign in again. All their other pages show as taken down too. You can reinstate them under Accounts."),
      confirmLabel: tr("Gỡ và khoá", "Take down and suspend"), destructive: true, reason: { label: tr("Lý do (ghi vào nhật ký)", "Reason (goes into the activity log)"), initial: REASONS[r.reason] || "" },
    });
    if (reason === false) return;
    try {
      await api(`admin/users/${r.user_id}/ban`, { method: "POST", json: { reason } });
      if (!r.hidden_at) await api("admin/pages/bulk", { method: "POST", json: { ids: [r.page_id], action: "hide", reason } });
      await resolve(r, "khoa-tai-khoan");
      toast.success(tr(`Đã gỡ trang và khoá ${r.user_email}.`, `Page taken down, ${r.user_email} suspended.`));
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("Chưa làm được.", "That didn't work.")); }
    refresh();
  };
  const skip = async (r: Report) => {
    try { await resolve(r, "bo-qua"); toast.success(tr("Đã bỏ qua các báo cáo về trang này.", "Dismissed the reports about this page.")); } catch (e) { toast.error(e instanceof Error ? e.message : tr("Chưa làm được.", "That didn't work.")); }
    refresh();
  };

  return (
    <>
      <PageHeader title={tr("Báo cáo chờ xử lý", "Open reports")} desc={tr("Mở trang để tự kiểm tra trước khi gỡ. Một quyết định đóng mọi báo cáo về cùng trang.", "Open the page and check it yourself before taking it down. One decision closes every report about the same page.")} />
      {q.isPending ? <Card className="py-0"><RowsSkeleton rows={3} /></Card>
        : q.isError ? <ErrorState title={tr("Không tải được báo cáo", "Couldn't load the reports")} error={q.error} onRetry={() => q.refetch()} />
        : !groups.size ? <Card className="py-0"><EmptyState icon={CircleCheck} title={tr("Không có báo cáo nào cần xử lý", "No reports to deal with")}>{tr("Khi người xem bấm “Báo vi phạm” trên một trang, báo cáo sẽ hiện ở đây.", "When a viewer presses “Report abuse” on a page, the report appears here.")}</EmptyState></Card>
        : (
          <div className="grid gap-3">
            {[...groups.values()].map((list) => {
              const r = list[0];
              const reasons = [...new Set(list.map((x) => x.reason))];
              return (
                <Card key={r.page_id} className="gap-3 p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="mr-auto min-w-0">
                      <h2 className="flex flex-wrap items-center gap-2 font-semibold">
                        {r.page_name ? <a href={`${viewOrigin}/${r.page_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">{r.page_name}<ExternalLink className="size-3.5 text-muted-foreground" /></a> : <span>{r.page_id} <Badge variant="secondary">{tr("đã bị xoá", "deleted")}</Badge></span>}
                        <Badge className="bg-danger-soft text-destructive">{list.length}{tr(" báo cáo", ` ${many(list.length, "report", "reports")}`)}</Badge>
                        {r.hidden_at && <Badge variant="secondary">{tr("Đã gỡ", "Taken down")}</Badge>}
                        {r.banned_at && <Badge className="bg-danger-soft text-destructive">{tr("Tài khoản đã khoá", "Account suspended")}</Badge>}
                      </h2>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">
                        <span className="font-mono">{r.page_id}</span>
                        {r.user_email && <>{tr(" · của ", " · by ")}<Link to={`/quan-tri/tai-khoan/${r.user_id}`} className="text-foreground hover:underline">{r.user_email}</Link></>}
                        <span title={fullDate(r.created_at)}>{tr(" · báo gần nhất ", " · last reported ")}{ago(r.created_at)}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {r.page_name && !r.hidden_at && <Button variant="outline" size="sm" className="text-destructive hover:bg-danger-soft hover:text-destructive" onClick={() => hide(r)}><Ban />{tr("Gỡ trang", "Take down")}</Button>}
                      {r.user_id && !r.banned_at && <Button variant="outline" size="sm" className="text-destructive hover:bg-danger-soft hover:text-destructive" onClick={() => ban(r)}><UserX />{tr("Gỡ và khoá", "Take down and suspend")}</Button>}
                      <Button variant="outline" size="sm" onClick={() => skip(r)}>{tr("Bỏ qua", "Dismiss")}</Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">{reasons.map((x) => <Badge key={x} variant="outline">{REASONS[x] || x} · {list.filter((y) => y.reason === x).length}</Badge>)}</div>
                  {list.some((x) => x.note) && (
                    <ul className="grid gap-1.5">{list.filter((x) => x.note).slice(0, 5).map((x) => (
                      <li key={x.id} className="border-l-2 pl-2.5 text-[13px] whitespace-pre-wrap text-muted-foreground">{x.note}<span className="ml-2 text-xs">· {ago(x.created_at)}</span></li>
                    ))}</ul>
                  )}
                </Card>
              );
            })}
          </div>
        )}
    </>
  );
}
