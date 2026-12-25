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
const LOCKED = "Trang đã bị gỡ nên không sửa hay xoá được";
const hasOriginal = (p: Page) => !["html", "image", undefined].includes(kindOf(p.file) ?? undefined);
const ending = (file: string) => `.${file.split(".").pop()}`;

const TABS = [["preview", Eye, "Xem trước"], ["share", Share2, "Chia sẻ"], ["info", Info, "Thông tin"]] as const;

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
    <section data-detail aria-label="Chi tiết trang" className="fixed inset-0 z-20 flex min-h-0 flex-col bg-background md:absolute">
      <div className="flex min-w-0 items-center gap-2 px-3 py-3 md:px-6 md:py-4">
        <Button ref={backRef} variant="ghost" size="icon" className="shrink-0 rounded-full" aria-label="Về tất cả trang" title="Về tất cả trang (Esc)" onClick={actions.back}><ArrowLeft className="size-5" /></Button>
        {renaming ? (
          <RenameForm initial={page.name} onDone={async (n) => { if (n === null || (await actions.rename(n))) setRenaming(false); }} />
        ) : (
          <>
            <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight md:text-xl" title={page.name}>{page.name}</h1>
            <span className="hidden min-w-0 shrink-0 xl:block"><StatusBadges s={{ hidden: !!page.hidden, expiresAt: page.expiresAt, hasPass: page.hasPass, missingCount: page.missingCount }} /></span>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {(actions.previous || actions.next) && (
                <span className="hidden items-center sm:flex">
                  <Button variant="ghost" size="icon" className="rounded-full" aria-label="Trang trước" disabled={!actions.previous} onClick={actions.previous}><ChevronLeft /></Button>
                  <Button variant="ghost" size="icon" className="rounded-full" aria-label="Trang sau" disabled={!actions.next} onClick={actions.next}><ChevronRight /></Button>
                </span>
              )}
              <Button variant="outline" className="rounded-full" disabled={locked} title={locked ? LOCKED : undefined} aria-label="Thay file" onClick={actions.replace}><RefreshCw /><span className="hidden sm:inline">Thay file</span></Button>
              <Button className="hidden rounded-full md:inline-flex" onClick={() => copyText(link)}><Copy />Sao chép link</Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="rounded-full" aria-label="Thao tác khác"><MoreHorizontal /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem disabled={locked} onSelect={() => setRenaming(true)}><Pencil />Đổi tên</DropdownMenuItem>
                  <DropdownMenuItem disabled={locked} onSelect={actions.editSource}><CodeXml />Sửa nội dung</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => actions.download()}><Download />Tải trang về máy (.html)</DropdownMenuItem>
                  {hasOriginal(page) && <DropdownMenuItem onSelect={() => actions.download(true)}><FileDown />Tải file gốc ({ending(page.file)})</DropdownMenuItem>}
                  <DropdownMenuItem onSelect={() => setTab("info")}><History />Các bản trước</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" disabled={locked} onSelect={actions.remove}><Trash2 />Xoá trang</DropdownMenuItem>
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
          <aside aria-label="Cài đặt trang" className="relative flex w-[400px] shrink-0 flex-col">
            <div className="grid gap-4 px-6 pb-4">
              <div className="flex items-center gap-1 rounded-xl border bg-card py-1.5 pr-1.5 pl-4">
                <output aria-label="Link chia sẻ" className="min-w-0 flex-1 truncate font-mono text-[13px] select-all">{link.replace(/^https?:\/\//, "")}</output>
                <Button asChild variant="ghost" size="sm" className="rounded-lg"><a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink />Mở</a></Button>
              </div>
              <div className="flex items-center justify-between">
                {tabs}
                <div className="flex" role="group" aria-label="Khung xem trước">
                  <Button variant={device === "desk" ? "secondary" : "ghost"} size="icon-sm" className="rounded-full" aria-label="Xem cỡ máy tính" title="Xem cỡ máy tính" aria-pressed={device === "desk"} onClick={() => setDevice("desk")}><Monitor /></Button>
                  <Button variant={device === "phone" ? "secondary" : "ghost"} size="icon-sm" className="rounded-full" aria-label="Xem cỡ điện thoại" title="Xem cỡ điện thoại" aria-pressed={device === "phone"} onClick={() => setDevice("phone")}><Smartphone /></Button>
                </div>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-10">{settings}</div>
            {panelHint}
          </aside>
        )}
      </div>

      <div className="flex gap-2 border-t p-3 md:hidden">
        <Button className="h-11 flex-1 rounded-full" onClick={() => copyText(link)}><Copy />Sao chép link</Button>
        <Button asChild variant="outline" className="h-11 rounded-full"><a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink />Mở</a></Button>
      </div>

      {replacing && (
        <div role="status" className="absolute top-4 left-1/2 z-20 w-[min(360px,calc(100%-32px))] -translate-x-1/2 rounded-xl border bg-popover p-3 text-[13px] shadow-md">
          Đang thay bằng {replacing.name} · {Math.round(replacing.progress * 100)}%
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

function OldNotice({ old, locked, onRestore, onClose }: { old: Version; locked: boolean; onRestore: () => Promise<boolean>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-warn-soft px-4 py-2 text-[13px]">
      <History className="size-4 shrink-0 text-warn" />
      <span className="min-w-48 flex-1">Đang xem bản {old.version}, dùng từ {fullDate(old.createdAt)}. Người mở link vẫn thấy bản hiện tại.</span>
      <span className="flex gap-1.5">
        <Button size="xs" disabled={locked || busy} title={locked ? LOCKED : undefined} onClick={async () => { setBusy(true); await onRestore(); setBusy(false); }}><Undo2 />Dùng lại bản này</Button>
        <Button size="xs" variant="outline" onClick={onClose}>Về bản hiện tại</Button>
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
          <p className="font-semibold">Chưa tải được phần xem trước</p>
          <p className="mt-1 text-sm text-muted-foreground">{old ? q.error.message : "Trang vẫn còn, link vẫn mở được."}</p>
          <Button variant="outline" className="mt-3" onClick={() => q.refetch()}><RotateCw />Thử lại</Button>
        </div>
      ) : (
        <div style={{ viewTransitionName: "sheet" }} className={cn("h-full w-full overflow-hidden border-t bg-frame lg:rounded-xl lg:border", device === "phone" && "lg:h-[min(100%,844px)] lg:w-[390px]")}>
          {/* sandboxed without allow-same-origin: the page cannot reach this app */}
          <iframe title={`Xem trước ${page.name}`} sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads" referrerPolicy="no-referrer" srcDoc={html} className="block size-full border-0 bg-white scheme-light-dark" />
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
    if (!(t > Date.now())) return setBad("Chọn một thời điểm sau bây giờ.");
    actions.setExpiry(t);
  };
  return (
    <div className="max-w-2xl">
      <Section title="Mật khẩu" desc="Có mật khẩu thì người nhận phải nhập đúng mới xem được. Nhập đúng một lần, 12 giờ sau mới phải nhập lại. Trang có mật khẩu không nhúng được vào trang khác.">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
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
        <RadioGroup disabled={!!page.hidden} value={page.expiresAt ? "" : "0"} onValueChange={(v) => actions.setExpiry(Number(v) ? Date.now() + Number(v) * 86400_000 : null)} className="flex flex-wrap gap-2" aria-label="Hạn dùng của link">
          {[[0, "Không hết hạn"], [1, "Hết hạn sau 1 ngày"], [7, "Hết hạn sau 7 ngày"], [30, "Hết hạn sau 30 ngày"]].map(([d, label]) => (
            <Label key={d} htmlFor={`exp-${d}`} className="flex cursor-pointer items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-[13px] font-normal has-[[data-state=checked]]:border-foreground has-[[data-state=checked]]:font-semibold">
              <RadioGroupItem id={`exp-${d}`} value={String(d)} />{label}
            </Label>
          ))}
        </RadioGroup>
        <form onSubmit={saveCustom} className="mt-3 flex flex-wrap items-center gap-2">
          <Label htmlFor="exp-at" className="text-[13px] font-normal text-muted-foreground">Hoặc đến đúng lúc</Label>
          <Input id="exp-at" type="datetime-local" value={custom} min={localInput(Date.now())} disabled={!!page.hidden} aria-invalid={!!bad} aria-describedby="exp-err"
            onChange={(e) => { setCustom(e.target.value); setBad(""); }} className="h-8 w-auto text-[13px]" />
          <Button variant="outline" size="sm" disabled={!!page.hidden || !custom || (!!page.expiresAt && custom === localInput(page.expiresAt))}>Đặt hạn</Button>
          {bad && <p id="exp-err" role="alert" className="text-[13px] text-destructive">{bad}</p>}
        </form>
        {page.expiresAt && (
          <p className={cn("mt-3 text-[13px]", expired ? "text-destructive" : "text-muted-foreground")}>
            {expired ? `Đã hết hạn lúc ${fullDate(page.expiresAt)}. Chọn hạn mới để mở lại link.` : `Hết hạn ${fullDate(page.expiresAt)} (${left(page.expiresAt)}). Chọn lại để tính từ bây giờ.`}
          </p>
        )}
      </Section>
      <Section title="Mã QR" desc="Quét bằng camera điện thoại để mở link này.">
        <Qr text={link} />
      </Section>
      {!page.hasPass && (
        <Section title="Nhúng vào website" desc="Dán đoạn mã này vào chỗ cần hiện trang trên website của bạn. Thay file ở đây thì chỗ nhúng cũng đổi theo.">
          <CodeBlock text={`<iframe src="${link}" title="${page.name.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" width="100%" height="600" style="border:0" loading="lazy"></iframe>`} copied="Đã sao chép mã nhúng." />
        </Section>
      )}
    </div>
  );
}

function InfoTab({ page, link, actions, onView }: { page: Page; link: string; actions: DetailActions; onView: (v: Version) => void }) {
  const rows: [string, React.ReactNode][] = [
    ["File", page.file || "–"],
    ["Dung lượng", <span className="tabular">{size(page.size)}</span>],
    ["Lượt mở link", page.views ? `${num(page.views)}${page.lastViewAt ? ` · gần nhất ${ago(page.lastViewAt)}` : ""} (tính cả lượt bạn tự mở)` : "Chưa có ai mở"],
    ["Tải lên", fullDate(page.createdAt)],
    ...(page.updatedAt ? [["Thay file gần nhất", `${fullDate(page.updatedAt)} · bản ${page.version}`] as [string, string]] : []),
    ...(page.charsetNote || !/^utf-?8$/i.test(page.charset) ? [["Bảng mã gốc", `${page.charset}${page.charsetNote ? ` · ${page.charsetNote}` : ""}`] as [string, string]] : []),
    ["Dữ liệu trang tự lưu", "Trang chạy tách biệt với mọi trang khác nên localStorage và cookie chỉ giữ được tới khi tải lại trang."],
    ...(page.hidden ? [["Đã bị gỡ", `${fullDate(page.hidden.at)}${page.hidden.reason ? ` · ${page.hidden.reason}` : ""}`] as [string, string]] : []),
  ];
  return (
    <div className="max-w-2xl">
      <Section title="Thông tin">
        <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
          {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>)}
        </dl>
      </Section>
      {page.missingCount > 0 && (
        <Section title={`File đi kèm bị thiếu (${page.missingCount})`} desc="Trang gọi các file này nhưng chúng không được tải lên cùng. Thả cả thư mục chứa trang vào đây, hoặc bấm “Thay file” rồi chọn file .html cùng các file này: tất cả được gộp vào trang.">
          <ul className="list-disc pl-5 font-mono text-xs leading-6">
            {page.missing.slice(0, 50).map((f) => <li key={f}>{f}</li>)}
            {page.missingCount > 50 && <li className="font-sans">và {page.missingCount - 50} file khác</li>}
          </ul>
        </Section>
      )}
      <Versions page={page} actions={actions} onView={onView} />
      <Section title="Xoá trang">
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-destructive/60 p-4">
          <p className="min-w-48 flex-1 text-[13px] text-muted-foreground">Link {link.replace(/^https?:\/\//, "")} ngừng hoạt động ngay, file và các bản trước bị xoá khỏi máy chủ. Không hoàn tác được.</p>
          <Button variant="outline" size="sm" disabled={!!page.hidden} className="border-destructive/60 text-destructive hover:bg-danger-soft hover:text-destructive" onClick={actions.remove}><Trash2 />Xoá trang</Button>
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
    if ((await confirm({ title: `Xoá bản ${v.version}?`, description: "Bản này mất hẳn, không lấy lại được. Trang đang dùng và link không đổi.", confirmLabel: "Xoá bản này", destructive: true })) === false) return;
    try {
      await api(`pages/${page.id}/versions/${v.version}`, { method: "DELETE" });
      qc.setQueryData<Version[]>(key, (old) => old?.filter((x) => x.version !== v.version));
      toast.success(`Đã xoá bản ${v.version}.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Xoá không được. Thử lại sau."); q.refetch(); }
  };
  return (
    <Section title="Các bản trước" desc="Mỗi lần thay file hay sửa nội dung, bản đang dùng được cất ở đây. Giữ 5 bản gần nhất, bản đăng bằng khoá API đếm riêng. Người có link không xem được.">
      {page.version === 1 || (q.isSuccess && !q.data.length) ? <p className="text-sm">Chưa có bản nào.</p>
        : q.isPending ? <div className="space-y-2" aria-busy="true"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
        : q.isError ? <p role="alert" className="text-sm">{q.error.message} <Button variant="link" className="h-auto p-0" onClick={() => q.refetch()}>Thử lại</Button></p>
        : (
          <ul className="divide-y rounded-xl border bg-card">
            {q.data.map((v) => (
              <li key={v.version} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                <span className="min-w-40 flex-1 text-sm">
                  <span className="font-medium">Bản {v.version}</span> <span className="break-all text-muted-foreground">{v.file}</span>
                  <span className="block text-[13px] text-muted-foreground"><span className="tabular">{size(v.size)}</span> · dùng từ {fullDate(v.createdAt)}{v.missingCount ? ` · thiếu ${v.missingCount} file` : ""}</span>
                </span>
                <span className="flex gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => onView(v)}><Eye />Xem</Button>
                  <Button variant="outline" size="sm" disabled={busy || !!page.hidden} title={page.hidden ? LOCKED : undefined} onClick={() => restore(v)}><Undo2 />Dùng lại</Button>
                  <Button variant="ghost" size="icon-sm" disabled={busy || !!page.hidden} aria-label={`Xoá bản ${v.version}`} className="text-muted-foreground hover:text-destructive" onClick={() => remove(v)}><Trash2 /></Button>
                </span>
              </li>
            ))}
          </ul>
        )}
    </Section>
  );
}
