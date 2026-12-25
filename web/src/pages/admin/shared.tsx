import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Ban, Eye, ExternalLink, MoreHorizontal, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { StatusBadges } from "@/components/common";
import { useConfirm } from "@/components/confirm";
import { selectColumn } from "@/components/data-table";
import { api } from "@/lib/api";
import { ago, fullDate, num, size } from "@/lib/format";
import type { AdminPage } from "@/lib/types";
import { tr } from "@/lib/i18n";

export const REASONS: Record<string, string> = {
  "lua-dao": tr("Lừa đảo, giả mạo", "Scam, impersonation"),
  "ma-doc": tr("Mã độc, tự tải file", "Malware, unwanted downloads"),
  "vi-pham": tr("Vi phạm pháp luật, xúc phạm", "Illegal or abusive content"),
  khac: tr("Lý do khác", "Something else"),
};
export const ACTIONS: Record<string, string> = {
  "go-trang": tr("Gỡ trang", "Take down page"),
  "hien-lai": tr("Hiện lại trang", "Put page back"),
  "xoa-trang": tr("Xoá trang", "Delete page"),
  "thay-file": tr("Thay file", "Replace file"),
  "khoi-phuc": tr("Khôi phục bản trước", "Restore an earlier version"),
  khoa: tr("Khoá tài khoản", "Suspend account"),
  "mo-khoa": tr("Mở khoá tài khoản", "Reinstate account"),
  "xu-ly-bao-cao": tr("Bỏ qua báo cáo", "Dismiss reports"),
  "xoa-het-trang": tr("Xoá hết trang", "Delete all pages"),
};

export function PageHeader({ title, desc, children }: { title: string; desc?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-3">
      <div className="mr-auto">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {desc && <p className="mt-1 text-sm text-muted-foreground">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

// Take down, put back or delete pages, one or many. Every admin table goes through here so the wording and the audit log match.
export function usePageModeration() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  return async (action: "hide" | "unhide" | "delete", rows: Pick<AdminPage, "id" | "name" | "owner_email">[]) => {
    if (!rows.length) return false;
    const many = rows.length > 1;
    const what = many ? `${rows.length} trang` : `“${rows[0].name}”`;
    let reason: string | false = "";
    if (action === "hide") {
      reason = await confirm({
        title: tr(`Gỡ ${what}?`, `Take down ${what}?`),
        description: tr("Link sẽ hiện thông báo trang đã bị gỡ. Chủ trang vẫn thấy trang trong danh sách của họ, kèm lý do. Hiện lại được bất cứ lúc nào.", "The link will say the page was taken down. The owner still sees the page in their list, with the reason. You can put it back at any time."),
        confirmLabel: many ? tr(`Gỡ ${rows.length} trang`, `Take down ${rows.length} pages`) : tr("Gỡ trang", "Take down page"),
        destructive: true,
        reason: { label: tr("Lý do (chủ trang sẽ thấy)", "Reason (the owner will see it)"), initial: tr("Vi phạm quy định sử dụng", "Broke the terms of use") },
      });
    } else if (action === "delete") {
      reason = await confirm({
        title: tr(`Xoá vĩnh viễn ${what}?`, `Delete ${what} forever?`),
        description: tr(`${many ? "Các trang" : "Trang"} bị xoá khỏi máy chủ, link ngừng hoạt động, chủ trang cũng không còn thấy. Không hoàn tác được.${many ? "" : ` Chủ trang: ${rows[0].owner_email}.`}`, `${many ? tr("Các trang", "The pages") : tr("Trang", "The page")} will be deleted from the server, links stop working and the owner no longer sees anything. This can't be undone.${many ? "" : tr(` Chủ trang: ${rows[0].owner_email}.`, ` Owner: ${rows[0].owner_email}.`)}`),
        confirmLabel: many ? tr(`Xoá ${rows.length} trang`, `Delete ${rows.length} pages`) : tr("Xoá vĩnh viễn", "Delete forever"),
        destructive: true,
      });
    }
    if (reason === false) return false;
    try {
      await api("admin/pages/bulk", { method: "POST", json: { ids: rows.map((r) => r.id), action, reason } });
      toast.success({ hide: tr(`Đã gỡ ${what}.`, `Took down ${what}.`), unhide: tr(`Đã hiện lại ${what}.`, `Put back ${what}.`), delete: tr(`Đã xoá ${what}.`, `Deleted ${what}.`) }[action]);
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["me"] }); // the report count on the "Quản trị" button
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Chưa làm được. Thử lại sau.", "That didn't work. Try again in a moment."));
      return false;
    }
  };
}

export function pageColumns(viewOrigin: string, moderate: ReturnType<typeof usePageModeration>, opts: { owner?: boolean } = {}): ColumnDef<AdminPage, any>[] {
  return [
    selectColumn<AdminPage>(),
    {
      accessorKey: "name",
      header: tr("Trang", "Page"),
      cell: ({ row: { original: p } }) => (
        <div className="min-w-0 max-w-[340px]">
          <a href={`${viewOrigin}/${p.id}`} target="_blank" rel="noopener noreferrer" className="block truncate font-medium hover:underline">{p.name}</a>
          <span className="font-mono text-xs text-muted-foreground">{p.id}</span>
        </div>
      ),
    },
    ...(opts.owner === false ? [] : [{
      accessorKey: "owner_email",
      header: tr("Chủ trang", "Owner"),
      cell: ({ row: { original: p } }: { row: { original: AdminPage } }) => (
        <Link to={`/quan-tri/tai-khoan/${p.owner_id}`} className="text-sm hover:underline">{p.owner_email}{p.owner_banned ? <span className="ml-1 text-xs text-destructive">{tr("(đã khoá)", "(suspended)")}</span> : null}</Link>
      ),
    } as ColumnDef<AdminPage, any>]),
    { accessorKey: "size", header: tr("Dung lượng", "Size"), cell: ({ getValue }) => <span className="tabular">{size(getValue())}</span>, meta: { className: "text-right" } },
    { accessorKey: "views", header: tr("Lượt mở", "Views"), cell: ({ getValue }) => <span className="tabular">{num(getValue())}</span>, meta: { className: "text-right" } },
    { accessorKey: "created_at", header: tr("Tải lên", "Uploaded"), cell: ({ getValue }) => <span title={fullDate(getValue())} className="text-muted-foreground">{ago(getValue())}</span> },
    {
      id: "status",
      header: tr("Trạng thái", "Status"),
      enableSorting: false,
      cell: ({ row: { original: p } }) => <StatusBadges compact s={{ hidden: !!p.hidden_at, openReports: p.open_reports, expiresAt: p.expires_at, hasPass: !!p.has_pass, missingCount: p.missing_count }} />,
    },
    {
      id: "actions",
      enableSorting: false,
      meta: { className: "w-10" },
      cell: ({ row: { original: p } }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={tr(`Thao tác với ${p.name}`, `Actions for ${p.name}`)}><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild><a href={`${viewOrigin}/${p.id}`} target="_blank" rel="noopener noreferrer"><ExternalLink />{tr("Mở trang", "Open page")}</a></DropdownMenuItem>
            {opts.owner !== false && <DropdownMenuItem asChild><Link to={`/quan-tri/tai-khoan/${p.owner_id}`}><User />{tr("Xem chủ trang", "See owner")}</Link></DropdownMenuItem>}
            <DropdownMenuSeparator />
            {p.hidden_at
              ? <DropdownMenuItem onSelect={() => moderate("unhide", [p])}><Eye />{tr("Hiện lại", "Put back")}</DropdownMenuItem>
              : <DropdownMenuItem onSelect={() => moderate("hide", [p])}><Ban />{tr("Gỡ trang", "Take down")}</DropdownMenuItem>}
            <DropdownMenuItem variant="destructive" onSelect={() => moderate("delete", [p])}><Trash2 />{tr("Xoá vĩnh viễn", "Delete forever")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];
}
