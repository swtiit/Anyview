import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle, Ban, ArrowLeft, ChevronLeft, ChevronRight, CodeXml, Copy, Download, ExternalLink, Eye, FileDown, History, Info, Lock, LockOpen, Monitor, MoreHorizontal,
  Pencil, RefreshCw, RotateCw, Share2, Smartphone, Trash2, TriangleAlert, Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cachedSource, CodeBlock, copyText, StatusBadges } from "@/components/common";
import { useConfirm } from "@/components/confirm";
import { useWide } from "@/components/Stage";
import { Qr } from "@/components/Qr";
import { api } from "@/lib/api";
import { kindOf } from "@/lib/convert";
import { previewDoc } from "@/lib/preview";
import { ago, fullDate, isExpired, left, num, size } from "@/lib/format";
import type { Page, Version } from "@/lib/types";
import { cn } from "@/lib/utils";
import { many, TERMS, tr } from "@/lib/i18n";

export type DetailActions = {
  rename: (name: string) => Promise<boolean>;
  remove: () => void;
  replace: () => void;
  restore: (version: number) => Promise<boolean>;
  editSource: () => void;
  /** The page as .html, or (`original`) the Markdown, table… it was made from. */
  download: (original?: boolean) => void;
  setPassword: () => void;
  clearPassword: () => void;
  setExpiry: (at: number | null) => void;
  back: () => void;
  previous?: () => void;
  next?: () => void;
};
type Tab = "preview" | "share" | "info";
const LOCKED = tr("Trang đã bị gỡ nên không sửa hay xoá được", "This page was taken down, so it can't be edited or deleted");
const hasOriginal = (p: Page) => !["html", "image", undefined].includes(kindOf(p.file) ?? undefined);
const ending = (file: string) => `.${file.split(".").pop()}`;

const TABS = [["preview", Eye, tr("Xem trước", "Preview")], ["share", Share2, tr("Chia sẻ", "Share")], ["info", Info, tr("Thông tin", "Info")]] as const;

// The page itself takes the room, its settings stand beside it. Narrow screens show one of them at a time.
export function PageDetail({ page, link, actions, replacing, stageRef, stageHint, panelHint }: {
  page: Page; link: string; actions: DetailActions; replacing: { name: string; progress: number } | null;
  stageRef: React.RefObject<HTMLDivElement | null>; stageHint: React.ReactNode; panelHint: React.ReactNode;
}) {
  const wide = useWide();
  const [tab, setTab] = useState<Tab>("preview");
  const [device, setDevice] = useState<"desk" | "phone">(() => (localStorage.getItem("treo.device") as "phone") || "desk");
  const [renaming, setRenaming] = useState(false);
  const [old, setOld] = useState<Version | null>(null); // an earlier version being looked at
  const locked = !!page.hidden; // the server refuses changes to a taken-down page; the buttons say so up front
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { backRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { setTab("preview"); setRenaming(false); }, [page.id]);
  useEffect(() => { setOld(null); }, [page.id, page.version]);
  useEffect(() => { try { localStorage.setItem("treo.device", device); } catch { /* private mode */ } }, [device]);

  const seeing = wide || tab === "preview", panel = tab === "info" ? "info" : "share";
  const tabs = (
    <Tabs value={wide ? panel : tab} onValueChange={(v) => setTab(v as Tab)}>
      <TabsList className="h-auto gap-1 rounded-full bg-card p-1">
        {TABS.filter(([v]) => !wide || v !== "preview").map(([v, Icon, label]) => (
          <TabsTrigger key={v} value={v} className="rounded-full border-0 px-3.5 py-1.5 text-[13px] data-[state=active]:bg-accent data-[state=active]:shadow-none dark:data-[state=active]:bg-accent"><Icon />{label}</TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
  const settings = panel === "share"
    ? <ShareTab page={page} link={link} actions={actions} />
    : <InfoTab page={page} link={link} actions={actions} onView={(v) => { setOld(v); if (!wide) setTab("preview"); }} />;

  return (
    <section data-detail aria-label={tr("Chi tiết trang", "Page details")} className="fixed inset-0 z-20 flex min-h-0 flex-col bg-background md:absolute">
      <div className="flex min-w-0 items-center gap-2 px-3 py-3 md:px-6 md:py-4">
        <Button ref={backRef} variant="ghost" size="icon" className="shrink-0 rounded-full" aria-label={tr("Về tất cả trang", "Back to all pages")} title={tr("Về tất cả trang (Esc)", "Back to all pages (Esc)")} onClick={actions.back}><ArrowLeft className="size-5" /></Button>
        {renaming ? (
          <RenameForm initial={page.name} onDone={async (n) => { if (n === null || (await actions.rename(n))) setRenaming(false); }} />
        ) : (
          <>
            <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight md:text-xl" title={page.name}>{page.name}</h1>
            <span className="hidden min-w-0 shrink-0 xl:block"><StatusBadges s={{ hidden: !!page.hidden, expiresAt: page.expiresAt, hasPass: page.hasPass, missingCount: page.missingCount }} /></span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {(actions.previous || actions.next) && (
                <span className="hidden items-center sm:flex">
                  <Button variant="ghost" size="icon" className="rounded-full" aria-label={tr("Trang trước", "Previous page")} disabled={!actions.previous} onClick={actions.previous}><ChevronLeft /></Button>
                  <Button variant="ghost" size="icon" className="rounded-full" aria-label={tr("Trang sau", "Next page")} disabled={!actions.next} onClick={actions.next}><ChevronRight /></Button>
                </span>
              )}
              <Button variant="outline" className="rounded-full" disabled={locked} title={locked ? LOCKED : undefined} aria-label={tr("Thay file", "Replace file")} onClick={actions.replace}><RefreshCw /><span className="hidden sm:inline">{tr("Thay file", "Replace file")}</span></Button>
              <Button className="hidden rounded-full md:inline-flex" onClick={() => copyText(link)}><Copy />{tr("Sao chép link", "Copy link")}</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="rounded-full" aria-label={tr("Thao tác khác", "More actions")}><MoreHorizontal /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem disabled={locked} onSelect={() => setRenaming(true)}><Pencil />{tr("Đổi tên", "Rename")}</DropdownMenuItem>
                  <DropdownMenuItem disabled={locked} onSelect={actions.editSource}><CodeXml />{tr("Sửa nội dung", "Edit content")}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => actions.download()}><Download />{tr("Tải trang về máy (.html)", "Download page (.html)")}</DropdownMenuItem>
                  {hasOriginal(page) && <DropdownMenuItem onSelect={() => actions.download(true)}><FileDown />{tr("Tải file gốc (", "Download original (")}{ending(page.file)})</DropdownMenuItem>}
                  <DropdownMenuItem onSelect={() => setTab("info")}><History />{tr("Các bản trước", "Earlier versions")}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" disabled={locked} onSelect={actions.remove}><Trash2 />{tr("Xoá trang", "Delete page")}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </>
        )}
      </div>

      {!wide && <div className="flex px-3 pb-3 md:px-6">{tabs}</div>}
      {old && seeing
        ? <OldNotice old={old} locked={locked} onRestore={() => actions.restore(old.version)} onClose={() => setOld(null)} />
        : <Notice page={page} goto={setTab} />}

      <div className="flex min-h-0 flex-1">
        <div ref={stageRef} className={cn("relative flex min-h-0 min-w-0 flex-1 flex-col", wide && "pb-6 pl-6")}>
          {seeing ? <Preview page={page} old={old} device={device} /> : <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10">{settings}</div>}
          {stageHint}
        </div>
        {wide && (
          <aside aria-label={tr("Cài đặt trang", "Page settings")} className="relative flex w-[400px] shrink-0 flex-col">
            <div className="grid gap-4 px-6 pb-4">
              <div className="flex items-center gap-1 rounded-xl border bg-card py-1.5 pr-1.5 pl-4">
                <output aria-label={tr("Link chia sẻ", "Share link")} className="min-w-0 flex-1 truncate font-mono text-[13px] select-all">{link.replace(/^https?:\/\//, "")}</output>
                <Button asChild variant="ghost" size="sm" className="rounded-lg"><a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink />{tr("Mở", "Open")}</a></Button>
              </div>
              <div className="flex items-center justify-between">
                {tabs}
                <div className="flex" role="group" aria-label={tr("Khung xem trước", "Preview")}>
                  <Button variant={device === "desk" ? "secondary" : "ghost"} size="icon-sm" className="rounded-full" aria-label={tr("Xem cỡ máy tính", "View at desktop size")} title={tr("Xem cỡ máy tính", "View at desktop size")} aria-pressed={device === "desk"} onClick={() => setDevice("desk")}><Monitor /></Button>
                  <Button variant={device === "phone" ? "secondary" : "ghost"} size="icon-sm" className="rounded-full" aria-label={tr("Xem cỡ điện thoại", "View at phone size")} title={tr("Xem cỡ điện thoại", "View at phone size")} aria-pressed={device === "phone"} onClick={() => setDevice("phone")}><Smartphone /></Button>
                </div>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-10">{settings}</div>
            {panelHint}
          </aside>
        )}
      </div>

      <div className="flex gap-2 border-t p-3 md:hidden">
        <Button className="h-11 flex-1 rounded-full" onClick={() => copyText(link)}><Copy />{tr("Sao chép link", "Copy link")}</Button>
        <Button asChild variant="outline" className="h-11 rounded-full"><a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink />{tr("Mở", "Open")}</a></Button>
      </div>

      {replacing && (
        <div role="status" className="absolute top-4 left-1/2 z-20 w-[min(360px,calc(100%-32px))] -translate-x-1/2 rounded-xl border bg-popover p-3 text-[13px] shadow-md">
          {tr("Đang thay bằng ", "Replacing with ")}{replacing.name} · {Math.round(replacing.progress * 100)}%
          <Progress value={replacing.progress * 100} className="mt-2 h-1.5" />
        </div>
      )}
    </section>
  );
}

function RenameForm({ initial, onDone }: { initial: string; onDone: (name: string | null) => void }) {
  const [v, setV] = useState(initial);
  return (
    <form className="flex flex-1 gap-1.5" onSubmit={(e) => { e.preventDefault(); onDone(v.trim() && v.trim() !== initial ? v.trim() : null); }}>
      <Label htmlFor="rename" className="sr-only">{tr("Tên mới", "New name")}</Label>
      <Input id="rename" autoFocus value={v} maxLength={120} className="h-8" onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onDone(null); } }} />
      <Button size="sm">{tr("Lưu", "Save")}</Button>
      <Button size="sm" type="button" variant="outline" onClick={() => onDone(null)}>{tr("Huỷ", "Cancel")}</Button>
    </form>
  );
}

function Notice({ page, goto }: { page: Page; goto: (t: Tab) => void }) {
  let tone = "warn", Icon = TriangleAlert, text: React.ReactNode = null, action: [string, Tab] | null = null;
  if (page.hidden) { tone = "err"; Icon = Ban; text = <>{tr("Trang đã bị gỡ vì vi phạm ", "This page was taken down for breaking the ")}<a className="underline underline-offset-3" href={TERMS}>{tr("quy định", "terms")}</a>{tr(". Người mở link thấy thông báo trang đã bị gỡ.", ". People opening the link are told it was taken down.")}</>; }
  else if (isExpired(page.expiresAt)) { tone = "err"; Icon = AlertCircle; text = tr("Link đã hết hạn, người mở link thấy thông báo hết hạn.", "This link has expired; people opening it are told so."); action = [tr("Gia hạn", "Extend"), "share"]; }
  else if (page.missingCount) { text = tr(`Trang gọi ${page.missingCount} file không được tải lên, người xem có thể thấy thiếu ảnh hoặc kiểu chữ.`, `The page asks for ${page.missingCount} ${many(page.missingCount, "file that wasn't", "files that weren't")} uploaded, so images or styles may be missing for viewers.`); action = [tr("Xem file nào", "See which files"), "info"]; }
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

function OldNotice({ old, locked, onRestore, onClose }: { old: Version; locked: boolean; onRestore: () => Promise<boolean>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-warn-soft px-4 py-2 text-[13px]">
      <History className="size-4 shrink-0 text-warn" />
      <span className="min-w-48 flex-1">{tr("Đang xem bản ", "You are looking at version ")}{old.version}{tr(", dùng từ ", ", in use from ")}{fullDate(old.createdAt)}{tr(". Người mở link vẫn thấy bản hiện tại.", ". People opening the link still see the current one.")}</span>
      <span className="flex gap-1.5">
        <Button size="xs" disabled={locked || busy} title={locked ? LOCKED : undefined} onClick={async () => { setBusy(true); await onRestore(); setBusy(false); }}><Undo2 />{tr("Dùng lại bản này", "Restore this version")}</Button>
        <Button size="xs" variant="outline" onClick={onClose}>{tr("Về bản hiện tại", "Back to current")}</Button>
      </span>
    </div>
  );
}

function Preview({ page, old, device }: { page: Page; old: Version | null; device: "desk" | "phone" }) {
  const version = old?.version ?? page.version;
  const q = useQuery({ queryKey: ["src", page.id, version], queryFn: () => cachedSource(page.id, version, !!old), staleTime: Infinity });
  const html = useMemo(() => q.data && previewDoc(q.data), [q.data]);
  return (
    <div className="flex min-h-0 flex-1 justify-center">
      {q.isPending ? (
        <div className="m-auto grid justify-items-center gap-2" aria-busy="true"><Skeleton className="h-3.5 w-56" /><Skeleton className="h-3 w-40" /></div>
      ) : q.isError ? (
        <div role="alert" className="m-auto max-w-sm text-center">
          <p className="font-semibold">{tr("Chưa tải được phần xem trước", "Couldn't load the preview")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{old ? q.error.message : tr("Trang vẫn còn, link vẫn mở được.", "The page is still there and its link still works.")}</p>
          <Button variant="outline" className="mt-3" onClick={() => q.refetch()}><RotateCw />{tr("Thử lại", "Try again")}</Button>
        </div>
      ) : (
        <div style={{ viewTransitionName: "sheet" }} className={cn("h-full w-full overflow-hidden border-t bg-frame lg:rounded-xl lg:border", device === "phone" && "lg:h-[min(100%,844px)] lg:w-[390px]")}>
          {/* sandboxed without allow-same-origin: the page cannot reach this app */}
          <iframe title={tr(`Xem trước ${page.name}`, `Preview of ${page.name}`)} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads" referrerPolicy="no-referrer" srcDoc={html} className="block size-full border-0 bg-white scheme-light-dark" />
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

// datetime-local wants local time without a zone.
const localInput = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

function ShareTab({ page, link, actions }: { page: Page; link: string; actions: DetailActions }) {
  const expired = isExpired(page.expiresAt);
  const [custom, setCustom] = useState("");
  const [bad, setBad] = useState("");
  useEffect(() => { setCustom(page.expiresAt && !isExpired(page.expiresAt) ? localInput(page.expiresAt) : ""); setBad(""); }, [page.id, page.expiresAt]);
  const saveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const t = new Date(custom).getTime();
    if (!(t > Date.now())) return setBad(tr("Chọn một thời điểm sau bây giờ.", "Choose a time later than now."));
    actions.setExpiry(t);
  };
  return (
    <div className="max-w-2xl">
      <Section title={tr("Mật khẩu", "Password")} desc={tr("Có mật khẩu thì người nhận phải nhập đúng mới xem được. Nhập đúng một lần, 12 giờ sau mới phải nhập lại. Trang có mật khẩu không nhúng được vào trang khác.", "With a password, the recipient has to enter it to see the page. After entering it once they won't be asked again for 12 hours. Pages with a password can't be embedded in other websites.")}>
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
          {page.hasPass ? <Lock className="size-4 text-primary" /> : <LockOpen className="size-4 text-muted-foreground" />}
          <div className="min-w-48 flex-1 text-sm">
            {page.hasPass ? tr("Cần mật khẩu để xem", "Password required") : tr("Ai có link đều xem được", "Anyone with the link can view")}
            <span className="block text-[13px] text-muted-foreground">{page.hasPass ? tr("Người nhận cần cả link và mật khẩu.", "The recipient needs both the link and the password.") : tr("Không cần mật khẩu.", "No password needed.")}</span>
          </div>
          {page.hasPass ? (
            <div className="flex gap-1.5"><Button variant="outline" size="sm" disabled={!!page.hidden} onClick={actions.setPassword}>{tr("Đổi mật khẩu", "Change password")}</Button><Button variant="outline" size="sm" disabled={!!page.hidden} onClick={actions.clearPassword}>{tr("Bỏ mật khẩu", "Remove password")}</Button></div>
          ) : <Button variant="outline" size="sm" disabled={!!page.hidden} onClick={actions.setPassword}><Lock />{tr("Đặt mật khẩu", "Set a password")}</Button>}
        </div>
      </Section>
      <Section title={tr("Hạn dùng", "Expiry")} desc={tr("Hết hạn thì link ngừng hoạt động, trang vẫn còn ở đây để bạn gia hạn.", "An expired link stops opening, but the page stays here so you can extend it.")}>
        <RadioGroup disabled={!!page.hidden} value={page.expiresAt ? "" : "0"} onValueChange={(v) => actions.setExpiry(Number(v) ? Date.now() + Number(v) * 86400_000 : null)} className="flex flex-wrap gap-2" aria-label={tr("Hạn dùng của link", "When the link expires")}>
          {[[0, tr("Không hết hạn", "Never expires")], [1, tr("Hết hạn sau 1 ngày", "Expires in 1 day")], [7, tr("Hết hạn sau 7 ngày", "Expires in 7 days")], [30, tr("Hết hạn sau 30 ngày", "Expires in 30 days")]].map(([d, label]) => (
            <Label key={d} htmlFor={`exp-${d}`} className="flex cursor-pointer items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-[13px] font-normal has-[[data-state=checked]]:border-foreground has-[[data-state=checked]]:font-semibold">
              <RadioGroupItem id={`exp-${d}`} value={String(d)} />{label}
            </Label>
          ))}
        </RadioGroup>
        <form onSubmit={saveCustom} className="mt-3 flex flex-wrap items-center gap-2">
          <Label htmlFor="exp-at" className="text-[13px] font-normal text-muted-foreground">{tr("Hoặc đến đúng lúc", "Or at an exact time")}</Label>
          <Input id="exp-at" type="datetime-local" value={custom} min={localInput(Date.now())} disabled={!!page.hidden} aria-invalid={!!bad} aria-describedby="exp-err"
            onChange={(e) => { setCustom(e.target.value); setBad(""); }} className="h-8 w-auto text-[13px]" />
          <Button variant="outline" size="sm" disabled={!!page.hidden || !custom || (!!page.expiresAt && custom === localInput(page.expiresAt))}>{tr("Đặt hạn", "Set expiry")}</Button>
          {bad && <p id="exp-err" role="alert" className="text-[13px] text-destructive">{bad}</p>}
        </form>
        {page.expiresAt && (
          <p className={cn("mt-3 text-[13px]", expired ? "text-destructive" : "text-muted-foreground")}>
            {expired ? tr(`Đã hết hạn lúc ${fullDate(page.expiresAt)}. Chọn hạn mới để mở lại link.`, `Expired ${fullDate(page.expiresAt)}. Choose a new time to open the link again.`) : tr(`Hết hạn ${fullDate(page.expiresAt)} (${left(page.expiresAt)}). Chọn lại để tính từ bây giờ.`, `Expires ${fullDate(page.expiresAt)} (${left(page.expiresAt)}). Choose again to count from now.`)}
          </p>
        )}
      </Section>
      <Section title={tr("Mã QR", "QR code")} desc={tr("Quét bằng camera điện thoại để mở link này.", "Scan it with a phone camera to open this link.")}>
        <Qr text={link} />
      </Section>
      {!page.hasPass && (
        <Section title={tr("Nhúng vào website", "Embed in a website")} desc={tr("Dán đoạn mã này vào chỗ cần hiện trang trên website của bạn. Thay file ở đây thì chỗ nhúng cũng đổi theo.", "Paste this code where the page should appear on your website. Replace the file here and the embedded page changes too.")}>
          <CodeBlock text={`<iframe src="${link}" title="${page.name.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" width="100%" height="600" style="border:0" loading="lazy"></iframe>`} copied={tr("Đã sao chép mã nhúng.", "Embed code copied.")} />
        </Section>
      )}
    </div>
  );
}

function InfoTab({ page, link, actions, onView }: { page: Page; link: string; actions: DetailActions; onView: (v: Version) => void }) {
  const rows: [string, React.ReactNode][] = [
    ["File", page.file || "–"],
    [tr("Dung lượng", "Size"), <span className="tabular">{size(page.size)}</span>],
    [tr("Lượt mở link", "Link views"), page.views ? tr(`${num(page.views)}${page.lastViewAt ? ` · gần nhất ${ago(page.lastViewAt)}` : ""} (tính cả lượt bạn tự mở)`, `${num(page.views)}${page.lastViewAt ? tr(` · gần nhất ${ago(page.lastViewAt)}`, ` · last ${ago(page.lastViewAt)}`) : ""} (your own included)`) : tr("Chưa có ai mở", "Nobody has opened it yet")],
    [tr("Tải lên", "Uploaded"), fullDate(page.createdAt)],
    ...(page.updatedAt ? [[tr("Thay file gần nhất", "File last replaced"), tr(`${fullDate(page.updatedAt)} · bản ${page.version}`, `${fullDate(page.updatedAt)} · version ${page.version}`)] as [string, string]] : []),
    ...(page.charsetNote || !/^utf-?8$/i.test(page.charset) ? [[tr("Bảng mã gốc", "Original encoding"), `${page.charset}${page.charsetNote ? ` · ${page.charsetNote}` : ""}`] as [string, string]] : []),
    [tr("Dữ liệu trang tự lưu", "Data the page stores"), tr("Trang chạy tách biệt với mọi trang khác nên localStorage và cookie chỉ giữ được tới khi tải lại trang.", "The page runs apart from every other page, so its localStorage and cookies last only until it is reloaded.")],
    ...(page.hidden ? [[tr("Đã bị gỡ", "Taken down"), `${fullDate(page.hidden.at)}${page.hidden.reason ? ` · ${page.hidden.reason}` : ""}`] as [string, string]] : []),
  ];
  return (
    <div className="max-w-2xl">
      <Section title={tr("Thông tin", "Info")}>
        <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
          {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>)}
        </dl>
      </Section>
      {page.missingCount > 0 && (
        <Section title={tr(`File đi kèm bị thiếu (${page.missingCount})`, `Missing files (${page.missingCount})`)} desc={tr("Trang gọi các file này nhưng chúng không được tải lên cùng. Thả cả thư mục chứa trang vào đây, hoặc bấm “Thay file” rồi chọn file .html cùng các file này: tất cả được gộp vào trang.", "The page asks for these files, but they weren't uploaded with it. Drop the whole folder with the page here, or use “Replace file” and choose the .html file together with these: everything is packed into the page.")}>
          <ul className="list-disc pl-5 font-mono text-xs leading-6">
            {page.missing.slice(0, 50).map((f) => <li key={f}>{f}</li>)}
            {page.missingCount > 50 && <li className="font-sans">{tr("và ", "and ")}{page.missingCount - 50}{tr(" file khác", ` more ${many(page.missingCount - 50, "file", "files")}`)}</li>}
          </ul>
        </Section>
      )}
      <Versions page={page} actions={actions} onView={onView} />
      <Section title={tr("Xoá trang", "Delete page")}>
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-destructive/60 p-4">
          <p className="min-w-48 flex-1 text-[13px] text-muted-foreground">{tr("Link ", "The link ")}{link.replace(/^https?:\/\//, "")}{tr(" ngừng hoạt động ngay, file và các bản trước bị xoá khỏi máy chủ. Không hoàn tác được.", " stops working right away, and the file and its earlier versions are deleted from the server. This can't be undone.")}</p>
          <Button variant="outline" size="sm" disabled={!!page.hidden} className="border-destructive/60 text-destructive hover:bg-danger-soft hover:text-destructive" onClick={actions.remove}><Trash2 />{tr("Xoá trang", "Delete page")}</Button>
        </div>
      </Section>
    </div>
  );
}

function Versions({ page, actions, onView }: { page: Page; actions: DetailActions; onView: (v: Version) => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const key = ["versions", page.id, page.version];
  const q = useQuery({ queryKey: key, enabled: page.version > 1, queryFn: () => api<{ versions: Version[] }>(`pages/${page.id}/versions`).then((r) => r.versions) });
  const restore = async (v: Version) => { setBusy(true); await actions.restore(v.version); setBusy(false); };
  const remove = async (v: Version) => {
    if ((await confirm({ title: tr(`Xoá bản ${v.version}?`, `Delete version ${v.version}?`), description: tr("Bản này mất hẳn, không lấy lại được. Trang đang dùng và link không đổi.", "This version will be gone for good. The current page and its link don't change."), confirmLabel: tr("Xoá bản này", "Delete this version"), destructive: true })) === false) return;
    try {
      await api(`pages/${page.id}/versions/${v.version}`, { method: "DELETE" });
      qc.setQueryData<Version[]>(key, (old) => old?.filter((x) => x.version !== v.version));
      toast.success(tr(`Đã xoá bản ${v.version}.`, `Deleted version ${v.version}.`));
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("Xoá không được. Thử lại sau.", "Couldn't delete. Try again in a moment.")); q.refetch(); }
  };
  return (
    <Section title={tr("Các bản trước", "Earlier versions")} desc={tr("Mỗi lần thay file hay sửa nội dung, bản đang dùng được cất ở đây. Giữ 5 bản gần nhất, bản đăng bằng khoá API đếm riêng. Người có link không xem được.", "Each time you replace the file or edit the content, the current version is kept here. The last 5 are kept, and versions published with an API key are counted separately. People with the link can't see them.")}>
      {page.version === 1 || (q.isSuccess && !q.data.length) ? <p className="text-sm">{tr("Chưa có bản nào.", "No versions yet.")}</p>
        : q.isPending ? <div className="space-y-2" aria-busy="true"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
        : q.isError ? <p role="alert" className="text-sm">{q.error.message} <Button variant="link" className="h-auto p-0" onClick={() => q.refetch()}>{tr("Thử lại", "Try again")}</Button></p>
        : (
          <ul className="divide-y rounded-xl border bg-card">
            {q.data.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                <span className="min-w-40 flex-1 text-sm">
                  <span className="font-medium">{tr("Bản ", "Version ")}{v.version}</span> <span className="break-all text-muted-foreground">{v.file}</span>
                  <span className="block text-[13px] text-muted-foreground"><span className="tabular">{size(v.size)}</span>{tr(" · dùng từ ", " · in use from ")}{fullDate(v.createdAt)}{v.missingCount ? tr(` · thiếu ${v.missingCount} file`, ` · ${v.missingCount} ${many(v.missingCount, "file", "files")} missing`) : ""}</span>
                </span>
                <span className="flex gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => onView(v)}><Eye />{tr("Xem", "View")}</Button>
                  <Button variant="outline" size="sm" disabled={busy || !!page.hidden} title={page.hidden ? LOCKED : undefined} onClick={() => restore(v)}><Undo2 />{tr("Dùng lại", "Restore")}</Button>
                  <Button variant="ghost" size="icon-sm" disabled={busy || !!page.hidden} aria-label={tr(`Xoá bản ${v.version}`, `Delete version ${v.version}`)} className="text-muted-foreground hover:text-destructive" onClick={() => remove(v)}><Trash2 /></Button>
                </span>
              </li>
            ))}
          </ul>
        )}
    </Section>
  );
}
