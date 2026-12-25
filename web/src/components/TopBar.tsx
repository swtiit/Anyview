import { Link } from "react-router";
import { ArrowLeft, Shield } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/AccountMenu";
import { Brand } from "@/components/Brand";
import type { Me } from "@/lib/types";

// The same bar on every signed-in screen; `here` names any screen other than the person's own pages.
export function TopBar({ me, here, usage = me.usage }: { me: Me; here?: string; usage?: Me["usage"] }) {
  return (
    <header className="flex h-13 items-center gap-2 border-b bg-background pr-3 pl-5 md:pr-8 md:pl-10">
      <Link to="/" aria-label="Anyview, trang của tôi" className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Brand /></Link>
      {here && <span className="hidden text-sm text-muted-foreground sm:inline">/ {here}</span>}
      <nav aria-label="Khu vực" className="ml-auto flex items-center gap-1">
        {here && <Button asChild variant="ghost" size="sm"><Link to="/"><ArrowLeft />Trang của tôi</Link></Button>}
        {me.user.role === "owner" && here !== "Quản trị" && (
          <Button asChild variant="ghost" size="sm">
            <Link to="/quan-tri"><Shield />Quản trị{me.openReports > 0 && <Badge className="ml-0.5 h-[18px] min-w-[18px] bg-destructive px-1 text-[11px] text-destructive-foreground" aria-label={`${me.openReports} báo cáo chưa xử lý`}>{me.openReports}</Badge>}</Link>
          </Button>
        )}
        <AccountMenu me={me} usage={usage} />
      </nav>
    </header>
  );
}
