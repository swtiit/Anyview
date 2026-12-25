import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, ErrorState, RowsSkeleton } from "@/components/common";
import { api } from "@/lib/api";
import { fullDate } from "@/lib/format";
import type { AuditEntry } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ACTIONS, PageHeader } from "./shared";
import { tr } from "@/lib/i18n";

const DESTRUCTIVE = new Set(["xoa-trang", "xoa-het-trang", "khoa", "go-trang"]);

export function AuditList({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) return <Card className="py-0"><EmptyState icon={History} title={tr("Chưa có thao tác nào", "Nothing has been done yet")}>{tr("Gỡ, xoá, khoá, mở khoá đều được ghi lại ở đây.", "Every takedown, deletion, suspension and reinstatement is recorded here.")}</EmptyState></Card>;
  return (
    <Card className="gap-0 py-0">
      <ol>
        {entries.map((a) => (
          <li key={a.id} className="grid gap-x-4 gap-y-1 border-b px-4 py-3 text-sm last:border-0 sm:grid-cols-[150px_1fr]">
            <time className="text-xs text-muted-foreground tabular sm:pt-0.5" dateTime={new Date(a.created_at).toISOString()}>{fullDate(a.created_at)}</time>
            <span className="min-w-0">
              <Badge variant="secondary" className={cn("mr-2", DESTRUCTIVE.has(a.action) && "bg-danger-soft text-destructive")}>{ACTIONS[a.action] || a.action}</Badge>
              {a.target_type === "user"
                ? <Link to={`/quan-tri/tai-khoan/${a.target_id}`} className="hover:underline">{a.detail || a.target_id}</Link>
                : <span>{a.detail || a.target_id}</span>}
              <span className="mt-0.5 block text-xs text-muted-foreground">{tr("bởi ", "by ")}{a.actor_email}{a.target_type === "page" && <>{tr(" · trang ", " · page ")}<span className="font-mono">{a.target_id}</span></>}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export default function Audit() {
  const q = useQuery({ queryKey: ["admin", "audit"], queryFn: () => api<{ audit: AuditEntry[] }>("admin/audit").then((r) => r.audit) });
  const [action, setAction] = useState("all");
  const rows = useMemo(() => (q.data ?? []).filter((a) => action === "all" || a.action === action), [q.data, action]);
  return (
    <>
      <PageHeader title={tr("Nhật ký", "Activity log")} desc={tr("Mọi lần gỡ, xoá, khoá và mở khoá, mới nhất ở trên. Giữ 1.000 dòng gần nhất.", "Every takedown, deletion, suspension and reinstatement, newest first. The last 1,000 entries are kept.")}>
        <Select value={action} onValueChange={setAction}>
          <SelectTrigger className="w-48" aria-label={tr("Lọc theo thao tác", "Filter by action")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Mọi thao tác", "All actions")}</SelectItem>
            {Object.entries(ACTIONS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
      </PageHeader>
      {q.isPending ? <Card className="py-0"><RowsSkeleton /></Card> : q.isError ? <ErrorState title={tr("Không tải được nhật ký", "Couldn't load the activity log")} error={q.error} onRetry={() => q.refetch()} /> : <AuditList entries={rows} />}
    </>
  );
}
