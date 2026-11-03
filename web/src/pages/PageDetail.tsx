import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle, Ban, ChevronLeft, Copy, Download, ExternalLink, Eye, Info, Link2, Lock, LockOpen, Monitor, MoreHorizontal,
  Pencil, RefreshCw, RotateCw, Share2, Smartphone, Trash2, TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cachedSource, copyText, StatusBadges } from "@/components/common";
import { fullDate, isExpired, left, size } from "@/lib/format";
import type { Page } from "@/lib/types";
import { cn } from "@/lib/utils";

export type DetailActions = {
  rename: (name: string) => Promise<boolean>;
  remove: () => void;
  replace: () => void;
  download: () => void;
  setPassword: () => void;
  clearPassword: () => void;
  setExpiry: (days: number) => void;
  back: () => void;
};
type Tab = "preview" | "share" | "info";
const LOCKED = "Trang đã bị gỡ nên không sửa hay xoá được";

export function PageDetail({ page, link, actions, dropActive, replacing }: {
  page: Page; link: string; actions: DetailActions; dropActive: boolean; replacing: { name: string; progress: number } | null;
}) {
  const [tab, setTab] = useState<Tab>("preview");
  const [device, setDevice] = useState<"desk" | "phone">(() => (localStorage.getItem("treo.device") as "phone") || "desk");
  const [renaming, setRenaming] = useState(false);
  const locked = !!page.hidden; // the server refuses changes to a taken-down page; the buttons say so up front
  useEffect(() => { setTab("preview"); setRenaming(false); }, [page.id]);
  useEffect(() => { try { localStorage.setItem("treo.device", device); } catch { /* private mode */ } }, [device]);

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="border-b bg-card px-4 pt-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon-sm" className="-ml-2 md:hidden" aria-label="Về danh sách" onClick={actions.back}><ChevronLeft /></Button>
          {renaming ? (
            <RenameForm initial={page.name} onDone={async (n) => { if (n === null || (await actions.rename(n))) setRenaming(false); }} />
          ) : (
            <>
              <h1 className="min-w-0 truncate text-[17px] font-semibold tracking-tight" title={page.name}>{page.name}</h1>
              <span className="hidden min-w-0 lg:block"><StatusBadges s={{ hidden: !!page.hidden, expiresAt: page.expiresAt, hasPass: page.hasPass, missingCount: page.missingCount }} /></span>
              <div className="ml-auto flex shrink-0 items-center gap-1.5">
                <Button variant="outline" size="sm" disabled={locked} title={locked ? LOCKED : undefined} onClick={actions.replace}><RefreshCw /><span className="hidden sm:inline">Thay file</span></Button>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="icon-sm" aria-label="Xoá trang" disabled={locked} className="text-destructive hover:bg-danger-soft hover:text-destructive" onClick={actions.remove}><Trash2 /></Button>
                  </TooltipTrigger>
                  <TooltipContent>{locked ? LOCKED : "Xoá trang"}</TooltipContent>
                </Tooltip>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button variant="outline" size="icon-sm" aria-label="Thao tác khác"><MoreHorizontal /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem disabled={locked} onSelect={() => setRenaming(true)}><Pencil />Đổi tên</DropdownMenuItem>
                    <DropdownMenuItem onSelect={actions.download}><Download />Tải file về máy</DropdownMenuItem>
                    <DropdownMenuItem asChild><a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink />Mở như người nhận</a></DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </>
          )}
        </div>

        <div className="mt-2.5 flex gap-1.5">
          <output aria-label="Link chia sẻ" className="hidden h-8 min-w-0 flex-1 items-center gap-2 truncate rounded-md border bg-background px-2.5 font-mono text-[13px] select-all sm:flex">
            <Link2 className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{link}</span>
          </output>
          <Button size="sm" className="flex-1 sm:flex-none" onClick={() => copyText(link)}><Copy />Sao chép link</Button>
          <Button asChild variant="outline" size="sm" className="flex-1 sm:flex-none"><a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink />Mở</a></Button>
        </div>

        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mt-2">
          <div className="flex items-end">
            <TabsList className="h-auto gap-1 rounded-none bg-transparent p-0">
              {([["preview", Eye, "Xem trước"], ["share", Share2, "Chia sẻ"], ["info", Info, "Thông tin"]] as const).map(([v, Icon, label]) => (
                <TabsTrigger key={v} value={v} className="rounded-none border-0 border-b-2 border-transparent px-2.5 pt-1.5 pb-2 text-[13px] data-[state=active]:border-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none dark:data-[state=active]:bg-transparent">
                  <Icon />{label}
                </TabsTrigger>
              ))}
            </TabsList>
            {tab === "preview" && (
              <div className="ml-auto hidden items-center gap-1 pb-1.5 md:flex" role="group" aria-label="Khung xem trước">
                <Button variant={device === "desk" ? "secondary" : "ghost"} size="xs" aria-pressed={device === "desk"} onClick={() => setDevice("desk")}><Monitor />Máy tính</Button>
                <Button variant={device === "phone" ? "secondary" : "ghost"} size="xs" aria-pressed={device === "phone"} onClick={() => setDevice("phone")}><Smartphone />Điện thoại</Button>
              </div>
            )}
          </div>
        </Tabs>
      </div>

      <Notice page={page} goto={setTab} />

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "preview" && <Preview page={page} device={device} />}
        {tab === "share" && <ShareTab page={page} actions={actions} />}
        {tab === "info" && <InfoTab page={page} link={link} actions={actions} />}
      </div>

      {dropActive && (
        <div className="pointer-events-none absolute inset-1.5 z-10 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-ok-soft/95 text-center">
          <div><RefreshCw className="mx-auto mb-2 size-7 text-primary" /><p className="text-base font-semibold">Thả để thay nội dung trang này</p><p className="text-sm text-muted-foreground">Link, mật khẩu và hạn dùng giữ nguyên</p></div>
        </div>
      )}
      {replacing && (
        <div role="status" className="absolute top-4 left-1/2 z-20 w-[min(360px,calc(100%-32px))] -translate-x-1/2 rounded-lg border bg-popover p-3 text-[13px] shadow-md">
          Đang thay bằng {replacing.name} · {Math.round(replacing.progress * 100)}%
          <Progress value={replacing.progress * 100} className="mt-2 h-1.5" />
        </div>
      )}
    </div>
  );
}

function RenameForm({ initial, onDone }: { initial: string; onDone: (name: string | null) => void }) {
  const [v, setV] = useState(initial);
  return (
    <form className="flex flex-1 gap-1.5" onSubmit={(e) => { e.preventDefault(); onDone(v.trim() && v.trim() !== initial ? v.trim() : null); }}>
      <Label htmlFor="rename" className="sr-only">Tên mới</Label>
      <Input id="rename" autoFocus value={v} maxLength={120} className="h-8" onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onDone(null); } }} />
      <Button size="sm">Lưu</Button>
      <Button size="sm" type="button" variant="outline" onClick={() => onDone(null)}>Huỷ</Button>
    </form>
  );
}

function Notice({ page, goto }: { page: Page; goto: (t: Tab) => void }) {
  let tone = "warn", Icon = TriangleAlert, text: React.ReactNode = null, action: [string, Tab] | null = null;
  if (page.hidden) { tone = "err"; Icon = Ban; text = <>Trang đã bị gỡ vì vi phạm <a className="underline underline-offset-3" href="/quy-dinh.html">quy định</a>. Người mở link thấy thông báo trang đã bị gỡ.</>; }
  else if (isExpired(page.expiresAt)) { tone = "err"; Icon = AlertCircle; text = "Link đã hết hạn, người mở link thấy thông báo hết hạn."; action = ["Gia hạn", "share"]; }
  else if (page.missingCount) { text = `Trang gọi ${page.missingCount} file không được tải lên, người xem có thể thấy thiếu ảnh hoặc kiểu chữ.`; action = ["Xem file nào", "info"]; }
  else if (page.charsetNote) text = page.charsetNote;
  if (!text) return null;
  return (
    <div role="note" className={cn("flex items-center gap-2 border-b px-4 py-2 text-[13px]", tone === "err" ? "bg-danger-soft" : "bg-warn-soft")}>
      <Icon className={cn("size-4 shrink-0", tone === "err" ? "text-destructive" : "text-warn")} />
      <span className="min-w-0 flex-1">{text}</span>
      {action && <Button variant="link" size="xs" className="h-auto p-0 text-foreground" onClick={() => goto(action![1])}>{action[0]}</Button>}
    </div>
  );
}

function Preview({ page, device }: { page: Page; device: "desk" | "phone" }) {
  const q = useQuery({ queryKey: ["src", page.id, page.version], queryFn: () => cachedSource(page.id, page.version), staleTime: Infinity });
  return (
    <div className="flex h-full min-h-[240px] justify-center bg-muted p-0 md:p-3">
      {q.isPending ? (
        <div className="m-auto grid justify-items-center gap-2" aria-busy="true"><Skeleton className="h-3.5 w-56" /><Skeleton className="h-3 w-40" /></div>
      ) : q.isError ? (
        <div role="alert" className="m-auto max-w-sm text-center">
          <p className="font-semibold">Chưa tải được phần xem trước</p>
          <p className="mt-1 text-sm text-muted-foreground">Trang vẫn còn, link vẫn mở được.</p>
          <Button variant="outline" className="mt-3" onClick={() => q.refetch()}><RotateCw />Thử lại</Button>
        </div>
      ) : (
        <div className={cn("h-full w-full overflow-hidden bg-frame md:rounded md:border md:shadow-sm", device === "phone" && "md:h-[min(100%,844px)] md:w-[390px]")}>
          {/* sandboxed without allow-same-origin: the page cannot reach this app */}
          <iframe title={`Xem trước ${page.name}`} sandbox="allow-scripts allow-popups allow-forms allow-modals" referrerPolicy="no-referrer" srcDoc={q.data} className="block size-full border-0 bg-white" />
        </div>
      )}
    </div>
  );
}

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="border-b py-6 first:pt-5 last:border-0">
      <h2 className="text-sm font-semibold">{title}</h2>
      {desc && <p className="mt-1 mb-3 text-[13px] text-muted-foreground">{desc}</p>}
      {children}
    </section>
  );
}

function ShareTab({ page, actions }: { page: Page; actions: DetailActions }) {
  const expired = isExpired(page.expiresAt);
  return (
    <div className="max-w-2xl px-5 pb-10">
      <Section title="Mật khẩu" desc="Có mật khẩu thì người nhận phải nhập đúng mới xem được. Nhập đúng một lần, 12 giờ sau mới phải nhập lại. Trang có mật khẩu chạy ở chế độ cách ly: script vẫn chạy, nhưng trang không dùng được localStorage, cookie hay nhúng vào trang khác.">
        <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-3">
          {page.hasPass ? <Lock className="size-4 text-primary" /> : <LockOpen className="size-4 text-muted-foreground" />}
          <div className="min-w-48 flex-1 text-sm">
            {page.hasPass ? "Cần mật khẩu để xem" : "Ai có link đều xem được"}
            <span className="block text-[13px] text-muted-foreground">{page.hasPass ? "Người nhận cần cả link và mật khẩu." : "Không cần mật khẩu."}</span>
          </div>
          {page.hasPass ? (
            <div className="flex gap-1.5"><Button variant="outline" size="sm" disabled={!!page.hidden} onClick={actions.setPassword}>Đổi mật khẩu</Button><Button variant="outline" size="sm" disabled={!!page.hidden} onClick={actions.clearPassword}>Bỏ mật khẩu</Button></div>
          ) : <Button variant="outline" size="sm" disabled={!!page.hidden} onClick={actions.setPassword}><Lock />Đặt mật khẩu</Button>}
        </div>
      </Section>
      <Section title="Hạn dùng" desc="Hết hạn thì link ngừng hoạt động, trang vẫn còn ở đây để bạn gia hạn.">
        <RadioGroup disabled={!!page.hidden} value={page.expiresAt ? "" : "0"} onValueChange={(v) => actions.setExpiry(Number(v))} className="flex flex-wrap gap-2" aria-label="Hạn dùng của link">
          {[[0, "Không hết hạn"], [1, "Hết hạn sau 1 ngày"], [7, "Hết hạn sau 7 ngày"], [30, "Hết hạn sau 30 ngày"]].map(([d, label]) => (
            <Label key={d} htmlFor={`exp-${d}`} className="flex cursor-pointer items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-[13px] font-normal has-[[data-state=checked]]:border-foreground has-[[data-state=checked]]:font-semibold">
              <RadioGroupItem id={`exp-${d}`} value={String(d)} />{label}
            </Label>
          ))}
        </RadioGroup>
        {page.expiresAt && (
          <p className={cn("mt-3 text-[13px]", expired ? "text-destructive" : "text-muted-foreground")}>
            {expired ? `Đã hết hạn lúc ${fullDate(page.expiresAt)}. Chọn hạn mới để mở lại link.` : `Hết hạn ${fullDate(page.expiresAt)} (${left(page.expiresAt)}). Chọn lại để tính từ bây giờ.`}
          </p>
        )}
      </Section>
    </div>
  );
}

function InfoTab({ page, link, actions }: { page: Page; link: string; actions: DetailActions }) {
  const rows: [string, React.ReactNode][] = [
    ["File", page.file || "–"],
    ["Dung lượng", <span className="tabular">{size(page.size)}</span>],
    ["Tải lên", fullDate(page.createdAt)],
    ...(page.updatedAt ? [["Thay file gần nhất", `${fullDate(page.updatedAt)} · bản thứ ${page.version}`] as [string, string]] : []),
    ["Bảng mã gốc", `${page.charset}${page.charsetNote ? ` · ${page.charsetNote}` : ""}`],
    ...(page.hidden ? [["Đã bị gỡ", `${fullDate(page.hidden.at)}${page.hidden.reason ? ` · ${page.hidden.reason}` : ""}`] as [string, string]] : []),
  ];
  return (
    <div className="max-w-2xl px-5 pb-10">
      <Section title="Thông tin">
        <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
          {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>)}
        </dl>
      </Section>
      {page.missingCount > 0 && (
        <Section title={`File đi kèm bị thiếu (${page.missingCount})`} desc="Trang gọi các file này theo đường dẫn tương đối, nhưng chỉ file .html được tải lên. Nhúng thẳng nội dung vào file .html (CSS trong thẻ <style>, ảnh dạng base64) hoặc đổi sang link đầy đủ bắt đầu bằng https://, rồi bấm “Thay file”.">
          <ul className="list-disc pl-5 font-mono text-xs leading-6">
            {page.missing.slice(0, 50).map((f) => <li key={f}>{f}</li>)}
            {page.missingCount > 50 && <li className="font-sans">và {page.missingCount - 50} file khác</li>}
          </ul>
        </Section>
      )}
      <Section title="Xoá trang">
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-destructive/60 p-3">
          <p className="min-w-48 flex-1 text-[13px] text-muted-foreground">Link {link.replace(/^https?:\/\//, "")} ngừng hoạt động ngay, file bị xoá khỏi máy chủ. Không hoàn tác được.</p>
          <Button variant="outline" size="sm" disabled={!!page.hidden} className="border-destructive/60 text-destructive hover:bg-danger-soft hover:text-destructive" onClick={actions.remove}><Trash2 />Xoá trang</Button>
        </div>
      </Section>
    </div>
  );
}
