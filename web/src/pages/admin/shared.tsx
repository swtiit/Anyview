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

export const REASONS: Record<string, string> = {
  "lua-dao": "Lừa đảo, giả mạo",
  "ma-doc": "Mã độc, tự tải file",
  "vi-pham": "Vi phạm pháp luật, xúc phạm",
  khac: "Lý do khác",
};
export const ACTIONS: Record<string, string> = {
  "go-trang": "Gỡ trang",
  "hien-lai": "Hiện lại trang",
  "xoa-trang": "Xoá trang",
  "thay-file": "Thay file",
  "khoi-phuc": "Khôi phục bản trước",
  khoa: "Khoá tài khoản",
  "mo-khoa": "Mở khoá tài khoản",
  "xu-ly-bao-cao": "Bỏ qua báo cáo",
  "xoa-het-trang": "Xoá hết trang",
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
        title: `Gỡ ${what}?`,
        description: "Link sẽ hiện thông báo trang đã bị gỡ. Chủ trang vẫn thấy trang trong danh sách của họ, kèm lý do. Hiện lại được bất cứ lúc nào.",
        confirmLabel: many ? `Gỡ ${rows.length} trang` : "Gỡ trang",
        destructive: true,
        reason: { label: "Lý do (chủ trang sẽ thấy)", initial: "Vi phạm quy định sử dụng" },
      });
    } else if (action === "delete") {
      reason = await confirm({
        title: `Xoá vĩnh viễn ${what}?`,
        description: `${many ? "Các trang" : "Trang"} bị xoá khỏi máy chủ, link ngừng hoạt động, chủ trang cũng không còn thấy. Không hoàn tác được.${many ? "" : ` Chủ trang: ${rows[0].owner_email}.`}`,
        confirmLabel: many ? `Xoá ${rows.length} trang` : "Xoá vĩnh viễn",
        destructive: true,
      });
    }
    if (reason === false) return false;
    try {
      await api("admin/pages/bulk", { method: "POST", json: { ids: rows.map((r) => r.id), action, reason } });
      toast.success({ hide: `Đã gỡ ${what}.`, unhide: `Đã hiện lại ${what}.`, delete: `Đã xoá ${what}.` }[action]);
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["me"] }); // the report count on the "Quản trị" button
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Chưa làm được. Thử lại sau.");
      return false;
    }
  };
}

export function pageColumns(viewOrigin: string, moderate: ReturnType<typeof usePageModeration>, opts: { owner?: boolean } = {}): ColumnDef<AdminPage, any>[] {
  return [
    selectColumn<AdminPage>(),
    {
      accessorKey: "name",
      header: "Trang",
      cell: ({ row: { original: p } }) => (
        <div className="min-w-0 max-w-[340px]">
          <a href={`${viewOrigin}/${p.id}`} target="_blank" rel="noopener noreferrer" className="block truncate font-medium hover:underline">{p.name}</a>
          <span className="font-mono text-xs text-muted-foreground">{p.id}</span>
        </div>
      ),
    },
    ...(opts.owner === false ? [] : [{
      accessorKey: "owner_email",
      header: "Chủ trang",
      cell: ({ row: { original: p } }: { row: { original: AdminPage } }) => (
        <Link to={`/quan-tri/tai-khoan/${p.owner_id}`} className="text-sm hover:underline">{p.owner_email}{p.owner_banned ? <span className="ml-1 text-xs text-destructive">(đã khoá)</span> : null}</Link>
      ),
    } as ColumnDef<AdminPage, any>]),
    { accessorKey: "size", header: "Dung lượng", cell: ({ getValue }) => <span className="tabular">{size(getValue())}</span>, meta: { className: "text-right" } },
    { accessorKey: "views", header: "Lượt mở", cell: ({ getValue }) => <span className="tabular">{num(getValue())}</span>, meta: { className: "text-right" } },
    { accessorKey: "created_at", header: "Tải lên", cell: ({ getValue }) => <span title={fullDate(getValue())} className="text-muted-foreground">{ago(getValue())}</span> },
    {
      id: "status",
      header: "Trạng thái",
      enableSorting: false,
      cell: ({ row: { original: p } }) => <StatusBadges compact s={{ hidden: !!p.hidden_at, openReports: p.open_reports, expiresAt: p.expires_at, hasPass: !!p.has_pass, missingCount: p.missing_count }} />,
    },
    {
      id: "actions",
      enableSorting: false,
      meta: { className: "w-10" },
      cell: ({ row: { original: p } }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Thao tác với ${p.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild><a href={`${viewOrigin}/${p.id}`} target="_blank" rel="noopener noreferrer"><ExternalLink />Mở trang</a></DropdownMenuItem>
            {opts.owner !== false && <DropdownMenuItem asChild><Link to={`/quan-tri/tai-khoan/${p.owner_id}`}><User />Xem chủ trang</Link></DropdownMenuItem>}
            <DropdownMenuSeparator />
            {p.hidden_at
              ? <DropdownMenuItem onSelect={() => moderate("unhide", [p])}><Eye />Hiện lại</DropdownMenuItem>
              : <DropdownMenuItem onSelect={() => moderate("hide", [p])}><Ban />Gỡ trang</DropdownMenuItem>}
            <DropdownMenuItem variant="destructive" onSelect={() => moderate("delete", [p])}><Trash2 />Xoá vĩnh viễn</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];
}
