import { Link } from "react-router";
import { ArrowLeft, Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/AccountMenu";
import { Brand } from "@/components/Brand";
import { LangPicker } from "@/components/LangPicker";
import type { Me } from "@/lib/types";
import { many, tr } from "@/lib/i18n";

// The same bar on every signed-in screen; `here` names any screen other than the person's own pages.
export function TopBar({ me, here, usage = me.usage }: { me: Me; here?: string; usage?: Me["usage"] }) {
  return (
    <header className="flex h-13 items-center gap-2 border-b bg-background pr-2 pl-4 sm:pr-3 sm:pl-5 md:pr-8 md:pl-10">
      <Link to="/" aria-label={tr("Anyview, trang của tôi", "Anyview, my pages")} className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Brand /></Link>
      {here && <span className="hidden text-sm text-muted-foreground sm:inline">/ {here}</span>}
      <nav aria-label={tr("Khu vực", "Sections")} className="ml-auto flex items-center sm:gap-1">
        {here && <Button asChild variant="ghost" size="sm" className="max-sm:px-2"><Link to="/"><ArrowLeft /><span className="sr-only sm:not-sr-only">{tr("Trang của tôi", "My pages")}</span></Link></Button>}
        {me.user.role === "owner" && here !== tr("Quản trị", "Admin") && (
          <Button asChild variant="ghost" size="sm" className="max-sm:px-2">
            <Link to="/quan-tri"><Shield /><span className="sr-only sm:not-sr-only">{tr("Quản trị", "Admin")}</span>{me.openReports > 0 && <Badge className="ml-0.5 h-[18px] min-w-[18px] bg-destructive px-1 text-[11px] text-destructive-foreground" aria-label={tr(`${me.openReports} báo cáo chưa xử lý`, `${me.openReports} open ${many(me.openReports, "report", "reports")}`)}>{me.openReports}</Badge>}</Link>
          </Button>
        )}
        <LangPicker />
        <AccountMenu me={me} usage={usage} />
      </nav>
    </header>
  );
}
