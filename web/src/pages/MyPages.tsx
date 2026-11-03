import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Copy, Download, ExternalLink, Eye, FileUp, MoreHorizontal, RefreshCw, RotateCw, Search, Shield, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AccountMenu } from "@/components/AccountMenu";
import { cachedSource, copyText, EmptyState, ErrorState, primeSource, RowsSkeleton, StatusBadges, Thumb } from "@/components/common";
import { useConfirm } from "@/components/confirm";
import { api, ApiError, sendHtml } from "@/lib/api";
import { ago, fullDate, isExpired, size } from "@/lib/format";
import { linkProof, MAX_BYTES, prepare } from "@/lib/html";
import type { Me, Page } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PageDetail, type DetailActions } from "./PageDetail";
import { Brand } from "./SignIn";

type Upload = { key: string; file: File; progress: number; error?: string; fatal?: boolean; abort?: () => void };
type Filter = "all" | "attention" | "pass" | "expiry";
type Sort = "new" | "old" | "name" | "size";

const readPref = <T,>(k: string, d: T): T => { try { return (localStorage.getItem(k) as T) || d; } catch { return d; } };
const writePref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const needsAttention = (p: Page) => !!(p.hidden || p.missingCount || isExpired(p.expiresAt) || p.charsetNote);
const isHtml = (f: File) => /\.html?$/i.test(f.name);

export default function MyPages({ me }: { me: Me }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const pagesQ = useQuery({ queryKey: ["pages"], queryFn: () => api<{ pages: Page[] }>("pages").then((r) => r.pages) });
  const pages = pagesQ.data ?? [];
  const setPages = (fn: (p: Page[]) => Page[]) => qc.setQueryData<Page[]>(["pages"], (old) => fn(old ?? []));

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>(() => readPref("treo.filter", "all"));
  const [sort, setSort] = useState<Sort>(() => readPref("treo.sort", "new"));
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [today, setToday] = useState(me.usage.today);
  const [replacing, setReplacing] = useState<{ id: string; name: string; progress: number } | null>(null);
  const [drop, setDrop] = useState<"list" | "detail" | null>(null);
  const [shareFor, setShareFor] = useState<Page | null>(null);
  const [pwFor, setPwFor] = useState<Page | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const link = (p: Page) => `${me.viewOrigin}/${p.id}`;
  const used = pages.reduce((s, p) => s + p.size, 0);
  const visible = useMemo(() => {
    const t = q.trim().toLowerCase();
    let list = pages.filter((p) => !t || `${p.name} ${p.file}`.toLowerCase().includes(t));
    if (filter === "attention") list = list.filter(needsAttention);
    if (filter === "pass") list = list.filter((p) => p.hasPass);
    if (filter === "expiry") list = list.filter((p) => p.expiresAt);
    const by: Record<Sort, (a: Page, b: Page) => number> = {
      new: (a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt),
      old: (a, b) => a.createdAt - b.createdAt,
      name: (a, b) => a.name.localeCompare(b.name, "vi"),
      size: (a, b) => b.size - a.size,
    };
    return [...list].sort(by[sort]);
  }, [pages, q, filter, sort]);
  const selected = pages.find((p) => p.id === selectedId) ?? null;

  // Desktop always shows a page; pick the first one once the list arrives.
  useEffect(() => {
    if (!selected && visible[0] && window.matchMedia("(min-width: 768px)").matches) setSelectedId(visible[0].id);
  }, [selected, visible]);
  useEffect(() => { writePref("treo.filter", filter); }, [filter]);
  useEffect(() => { writePref("treo.sort", sort); }, [sort]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=dialog]")) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === "Escape" && mobileDetail && !document.querySelector("[role=dialog], [role=alertdialog], [role=menu]")) setMobileDetail(false);
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [mobileDetail]);

  /* ---------- uploads ---------- */
  function check(file: File, replacingSize = 0) {
    if (!isHtml(file)) return "Chỉ nhận file .html hoặc .htm";
    if (file.size > MAX_BYTES) return `File ${size(file.size)}, vượt giới hạn 10 MB`;
    if (used - replacingSize + file.size > me.limits.bytes) return `Tài khoản sẽ vượt ${size(me.limits.bytes)}. Xoá bớt trang cũ rồi thử lại.`;
    if (me.limits.perDay && today >= me.limits.perDay) return `Hôm nay đã tải lên ${me.limits.perDay} lần, mức tối đa mỗi ngày. Thử lại sau 7 giờ sáng mai.`;
    return null;
  }
  const patchUpload = (key: string, v: Partial<Upload> | null) =>
    setUploads((us) => v === null ? us.filter((u) => u.key !== key) : us.map((u) => (u.key === key ? { ...u, ...v } : u)));

  function addFiles(list: FileList | File[]) {
    const files = [...list];
    const fresh = files.map((file) => {
      const bad = check(file);
      return { key: crypto.randomUUID(), file, progress: 0, ...(bad ? { error: bad, fatal: true } : {}) } as Upload;
    });
    setUploads((us) => [...fresh, ...us]);
    fresh.filter((u) => !u.error).forEach((u) => start(u, files.length === 1));
  }
  async function start(u: Upload, single: boolean) {
    patchUpload(u.key, { progress: 0, error: undefined });
    let prep;
    try { prep = await prepare(u.file); } catch { return patchUpload(u.key, { error: "Không đọc được file. Thử lại?" }); }
    const req = sendHtml("POST", "/api/pages", prep.html, prep.meta, (p) => patchUpload(u.key, { progress: p }));
    patchUpload(u.key, { abort: req.abort });
    const { status, data } = await req.done;
    if (status === -1) return patchUpload(u.key, null);
    if (status === 401) { patchUpload(u.key, null); return qc.setQueryData(["me"], null); }
    if (status !== 201 || !data?.page) {
      return patchUpload(u.key, { error: data?.error || (status ? `Tải lên không được (lỗi ${status}). Thử lại?` : "Mất kết nối khi tải lên. Thử lại?"), fatal: [403, 413, 429, 507].includes(status) });
    }
    const page: Page = data.page;
    primeSource(page.id, page.version, prep.html);
    setPages((ps) => [page, ...ps]);
    setToday((n) => n + 1);
    patchUpload(u.key, null);
    setSelectedId(page.id);
    if (single) setShareFor(page);
    else toast.success(`Đã tải lên “${page.name}”.`, { action: { label: "Sao chép link", onClick: () => copyText(link(page)) } });
  }

  async function replaceWith(p: Page, file: File) {
    const bad = check(file, p.size);
    if (bad) return toast.error(bad);
    const ok = await confirm({
      title: `Thay nội dung “${p.name}”?`,
      description: `Trang sẽ dùng file ${file.name} (${size(file.size)}). Ai mở link ${link(p).replace(/^https?:\/\//, "")} từ giờ sẽ thấy bản mới. Link, mật khẩu và hạn dùng giữ nguyên.`,
      confirmLabel: "Thay file",
    });
    if (ok === false) return;
    let prep;
    try { prep = await prepare(file); } catch { return toast.error("Không đọc được file."); }
    setReplacing({ id: p.id, name: file.name, progress: 0 });
    const req = sendHtml("PUT", `/api/pages/${p.id}`, prep.html, prep.meta, (x) => setReplacing((r) => r && { ...r, progress: x }));
    const { status, data } = await req.done;
    setReplacing(null);
    if (status === 401) return qc.setQueryData(["me"], null);
    if (status !== 200 || !data?.page) return toast.error(data?.error || "Thay file không được. Thử lại sau.");
    const np: Page = data.page;
    primeSource(np.id, np.version, prep.html);
    setPages((ps) => ps.map((x) => (x.id === np.id ? np : x)));
    setToday((n) => n + 1);
    if (np.missingCount) toast.warning(`Đã thay file, nhưng trang gọi ${np.missingCount} file không có.`);
    else toast.success("Đã thay file. Link vẫn như cũ.");
  }

  /* ---------- page actions ---------- */
  async function patch(p: Page, body: object, msg?: string, undo?: (r: any) => { label: string; onClick: () => void } | undefined) {
    try {
      const r = await api<{ page: Page; prevPass: unknown }>(`pages/${p.id}`, { method: "PATCH", json: body });
      setPages((ps) => ps.map((x) => (x.id === p.id ? r.page : x)));
      if (msg) toast.success(msg, { action: undo?.(r) });
      return r;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) qc.setQueryData(["me"], null);
      else toast.error(e instanceof Error ? e.message : "Lưu không được. Thử lại sau.");
      return null;
    }
  }
  async function removeIds(ids: string[]) {
    const names = pages.filter((p) => ids.includes(p.id));
    const one = names.length === 1 ? names[0] : null;
    const ok = await confirm({
      title: one ? "Xoá trang này?" : `Xoá ${names.length} trang?`,
      description: one
        ? `“${one.name}” sẽ bị xoá và link ${link(one).replace(/^https?:\/\//, "")} ngừng hoạt động. Người đã nhận link sẽ thấy trang báo không tìm thấy. Không hoàn tác được.`
        : `${names.length} trang sẽ bị xoá và cả ${names.length} link ngừng hoạt động. Người đã nhận link sẽ thấy trang báo không tìm thấy. Không hoàn tác được.`,
      confirmLabel: one ? "Xoá vĩnh viễn" : `Xoá ${names.length} trang`,
      destructive: true,
    });
    if (ok === false) return;
    try {
      const r = await api<{ deleted: string[] }>("pages/xoa", { method: "POST", json: { ids } });
      const gone = new Set(r.deleted);
      const order = visible.map((p) => p.id);
      const next = order.slice(order.indexOf(ids[0])).concat(order).find((id) => !gone.has(id)) ?? null;
      setPages((ps) => ps.filter((p) => !gone.has(p.id)));
      setChecked(new Set());
      if (selectedId && gone.has(selectedId)) { setSelectedId(next); setMobileDetail(false); }
      const kept = ids.length - r.deleted.length; // pages taken down for a violation can't be deleted by their owner
      if (kept) toast.warning(`Đã xoá ${r.deleted.length} trang. ${kept} trang đã bị gỡ vì vi phạm nên không xoá được.`);
      else toast.success(one ? `Đã xoá “${one.name}”.` : `Đã xoá ${r.deleted.length} trang.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Xoá không được. Thử lại sau.");
    }
  }
  async function download(p: Page) {
    try {
      const html = await cachedSource(p.id, p.version);
      const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" })),
        download: /\.html?$/i.test(p.file) ? p.file : `${p.name}.html`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch { toast.error("Chưa tải được file về. Thử lại sau."); }
  }
  const actionsFor = (p: Page): DetailActions => ({
    rename: async (name) => !!(await patch(p, { name }, "Đã đổi tên.")),
    remove: () => removeIds([p.id]),
    replace: () => replaceRef.current?.click(),
    download: () => download(p),
    setPassword: () => setPwFor(p),
    clearPassword: () => patch(p, { clearPass: true }, "Đã bỏ mật khẩu. Ai có link đều xem được.",
      (r) => r.prevPass ? { label: "Hoàn tác", onClick: () => patch(p, { restorePass: r.prevPass }, "Đã đặt lại mật khẩu cũ.") } : undefined),
    setExpiry: (days) => {
      const old = p.expiresAt;
      const expiresAt = days ? Date.now() + days * 86400_000 : null;
      patch(p, { expiresAt }, expiresAt ? `Link hết hạn lúc ${fullDate(expiresAt)}.` : "Link không còn hạn dùng.",
        () => ({ label: "Hoàn tác", onClick: () => patch(p, { expiresAt: old }, "Đã trả lại hạn dùng cũ.") }));
    },
    back: () => setMobileDetail(false),
  });

  /* ---------- drag and drop: list side makes new pages, an open page gets its file replaced ---------- */
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types || [])].includes("Files");
    const where = (e: DragEvent) => (detailRef.current?.contains(e.target as Node) && selected ? "detail" : "list");
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; setDrop(where(e)); };
    const over = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); setDrop(where(e)); };
    const leave = () => { if (--depth <= 0) { depth = 0; setDrop(null); } };
    const dropped = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); depth = 0; setDrop(null);
      const files = e.dataTransfer!.files;
      if (where(e) === "detail" && selected) {
        if (files.length > 1) return toast.error("Thả một file thôi để thay trang này. Muốn tạo nhiều trang mới, thả vào danh sách bên trái.");
        replaceWith(selected, files[0]);
      } else addFiles(files);
    };
    addEventListener("dragenter", enter); addEventListener("dragover", over); addEventListener("dragleave", leave); addEventListener("drop", dropped);
    return () => { removeEventListener("dragenter", enter); removeEventListener("dragover", over); removeEventListener("dragleave", leave); removeEventListener("drop", dropped); };
  });

  /* ---------- view ---------- */
  const empty = pagesQ.isSuccess && !pages.length && !uploads.length;
  const allVisibleChecked = visible.length > 0 && visible.every((p) => checked.has(p.id));
  const toggle = (id: string) => setChecked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selecting = checked.size > 0;

  return (
    <div className="grid h-full grid-rows-[52px_1fr]">
      <header className="flex items-center gap-2 border-b bg-card pr-3 pl-4">
        <Brand className="mr-auto" />
        <Button size="sm" onClick={() => fileRef.current?.click()}><Upload /><span className="hidden sm:inline">Tải trang lên</span></Button>
        {me.user.role === "owner" && (
          <Button asChild variant="ghost" size="sm">
            <Link to="/quan-tri"><Shield />Quản trị{me.openReports > 0 && <Badge className="ml-0.5 h-[18px] min-w-[18px] bg-destructive px-1 text-[11px] text-white">{me.openReports}</Badge>}</Link>
          </Button>
        )}
        <AccountMenu me={me} usage={{ bytes: used, pages: pages.length, today }} />
      </header>

      <div className="grid min-h-0 md:grid-cols-[minmax(300px,380px)_1fr]">
        <aside className={cn("flex min-h-0 flex-col border-r bg-card", mobileDetail && "hidden md:flex")} aria-label="Trang đã tải lên">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className={cn(
              "m-3 flex items-center gap-2.5 rounded-md border-[1.5px] border-dashed border-input bg-background px-3.5 py-3 text-left text-sm text-muted-foreground transition-colors hover:border-muted-foreground",
              empty && "flex-col py-10 text-center",
              drop === "list" && "border-solid border-primary bg-ok-soft text-foreground",
            )}
          >
            <FileUp className={cn("size-4 shrink-0", empty && "size-6")} />
            <span>Thả file .html {empty ? "vào đây " : ""}hoặc <span className="text-foreground underline decoration-input underline-offset-3">chọn file</span></span>
            <span className={cn("text-xs", empty ? "" : "ml-auto hidden whitespace-nowrap lg:inline")}>{empty ? "Chọn được nhiều file · tối đa 10 MB mỗi file. Mỗi file thành một link riêng." : "tối đa 10 MB"}</span>
          </button>
          <input ref={fileRef} type="file" accept=".html,.htm,text/html" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ""; }} />
          <input ref={replaceRef} type="file" accept=".html,.htm,text/html" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f && selected) replaceWith(selected, f); }} />

          {pages.length > 0 && (selecting ? (
            <div className="mx-3 mb-2.5 flex items-center gap-1.5 rounded-md bg-foreground px-2 py-1.5 text-background">
              <Button variant="ghost" size="icon-xs" aria-label="Bỏ chọn" className="text-background hover:bg-background/15 hover:text-background" onClick={() => setChecked(new Set())}><X /></Button>
              <span className="mr-auto text-[13px] font-medium tabular">Đã chọn {checked.size}</span>
              <Button variant="ghost" size="xs" className="text-background hover:bg-background/15 hover:text-background" onClick={() => copyText(pages.filter((p) => checked.has(p.id)).map(link).join("\n"), `Đã sao chép ${checked.size} link.`)}><Copy />Sao chép link</Button>
              <Button variant="destructive" size="xs" onClick={() => removeIds([...checked])}><Trash2 />Xoá</Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 px-3 pb-2.5 sm:grid-cols-[1fr_auto_auto]">
              <div className="relative col-span-2 sm:col-span-1">
                <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
                <Label htmlFor="q" className="sr-only">Tìm theo tên</Label>
                <Input id="q" ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trang" title="Phím tắt: /" className="h-8 pl-8 text-[13px]" />
              </div>
              <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
                <SelectTrigger size="sm" className="h-8 w-full text-[13px] sm:w-[100px]" aria-label="Lọc"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả</SelectItem><SelectItem value="attention">Cần chú ý</SelectItem>
                  <SelectItem value="pass">Có mật khẩu</SelectItem><SelectItem value="expiry">Có hạn dùng</SelectItem>
                </SelectContent>
              </Select>
              <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
                <SelectTrigger size="sm" className="h-8 w-full text-[13px] sm:w-[100px]" aria-label="Sắp xếp"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">Mới nhất</SelectItem><SelectItem value="old">Cũ nhất</SelectItem>
                  <SelectItem value="name">Tên A–Z</SelectItem><SelectItem value="size">Lớn nhất</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ))}
          {pages.length > 0 && (
            <div className="flex items-center gap-2 px-4 pb-1.5 text-xs text-muted-foreground">
              <Checkbox aria-label="Chọn tất cả trang đang hiện" checked={allVisibleChecked ? true : checked.size ? "indeterminate" : false}
                onCheckedChange={(v) => setChecked(v ? new Set(visible.map((p) => p.id)) : new Set())} />
              <span className="tabular">{q || filter !== "all" ? `${visible.length} / ${pages.length} trang` : `${pages.length} trang`}</span>
              {(q || filter !== "all") && <Button variant="link" size="xs" className="ml-auto h-auto p-0 text-xs" onClick={() => { setQ(""); setFilter("all"); }}>Xem tất cả</Button>}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto border-t" aria-busy={pagesQ.isPending}>
            {uploads.map((u) => <UploadRow key={u.key} u={u} onRetry={() => start(u, true)} onDismiss={() => patchUpload(u.key, null)} />)}
            {pagesQ.isPending ? <RowsSkeleton rows={4} />
              : pagesQ.isError ? <ErrorState title="Không tải được danh sách trang" error={pagesQ.error} onRetry={() => pagesQ.refetch()} />
              : empty ? <EmptyState title="Chưa có trang nào">Tải file .html đầu tiên lên, bạn sẽ có ngay một link để gửi cho người khác xem.</EmptyState>
              : !visible.length ? (
                <EmptyState icon={Search} title="Không có trang nào khớp" action={<Button variant="outline" onClick={() => { setQ(""); setFilter("all"); }}>Xem tất cả {pages.length} trang</Button>}>
                  {q ? `Không có trang nào tên “${q}”${filter !== "all" ? " trong bộ lọc này" : ""}.` : "Bộ lọc này chưa có trang nào."}
                </EmptyState>
              ) : visible.map((p) => (
                <div key={p.id} aria-current={p.id === selectedId} className={cn("group flex items-center gap-1 border-b pr-1.5 hover:bg-background", p.id === selectedId && "bg-ok-soft shadow-[inset_3px_0_0_var(--primary)] hover:bg-ok-soft", checked.has(p.id) && "bg-accent")}>
                  <Checkbox aria-label={`Chọn ${p.name}`} checked={checked.has(p.id)} onCheckedChange={() => toggle(p.id)}
                    className={cn("ml-3 shrink-0 transition-opacity", !selecting && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100")} />
                  <button className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-1 pl-2 text-left" onClick={() => { if (selecting) return toggle(p.id); setSelectedId(p.id); setMobileDetail(true); }}>
                    <Thumb id={p.id} version={p.version} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span className="tabular">{size(p.size)}</span>
                        <span title={p.updatedAt ? `Thay file ${fullDate(p.updatedAt)}` : `Tải lên ${fullDate(p.createdAt)}`}>{ago(p.updatedAt || p.createdAt)}</span>
                        <StatusBadges compact s={{ hidden: !!p.hidden, expiresAt: p.expiresAt, hasPass: p.hasPass, missingCount: p.missingCount }} />
                      </span>
                    </span>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Thao tác với ${p.name}`} className="shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"><MoreHorizontal /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => copyText(link(p))}><Copy />Sao chép link</DropdownMenuItem>
                      <DropdownMenuItem asChild><a href={link(p)} target="_blank" rel="noopener noreferrer"><ExternalLink />Mở như người nhận</a></DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => { setSelectedId(p.id); setTimeout(() => replaceRef.current?.click()); }}><RefreshCw />Thay file</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => download(p)}><Download />Tải file về máy</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onSelect={() => removeIds([p.id])}><Trash2 />Xoá trang</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              ))}
          </div>
        </aside>

        <section ref={detailRef} aria-label="Chi tiết trang" className={cn("min-h-0 min-w-0", mobileDetail ? "fixed inset-0 z-20 bg-background md:static" : "hidden md:block")}>
          {selected ? (
            <PageDetail page={selected} link={link(selected)} actions={actionsFor(selected)} dropActive={drop === "detail"} replacing={replacing?.id === selected.id ? replacing : null} />
          ) : (
            <div className="grid h-full place-items-center bg-muted">
              {pagesQ.isSuccess && <EmptyState icon={Eye} title={pages.length ? "Chọn một trang để xem" : "Xem trước ở đây"}>{pages.length ? "Bấm vào một trang ở danh sách bên trái." : "Trang bạn tải lên sẽ hiện ở đây, đúng như người nhận link nhìn thấy."}</EmptyState>}
            </div>
          )}
        </section>
      </div>

      <ShareDialog page={shareFor} link={shareFor ? link(shareFor) : ""} onClose={() => setShareFor(null)} onPassword={(p) => { setShareFor(null); setPwFor(p); }} />
      <PasswordDialog page={pwFor} onClose={() => setPwFor(null)} onSave={async (p, pw) => !!(await patch(p, { pass: await linkProof(pw) }, p.hasPass ? "Đã đổi mật khẩu link." : "Đã đặt mật khẩu. Nhớ gửi mật khẩu cho người nhận."))} />
    </div>
  );
}

function UploadRow({ u, onRetry, onDismiss }: { u: Upload; onRetry: () => void; onDismiss: () => void }) {
  const pct = Math.round(u.progress * 100);
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 border-b px-4 py-2.5">
      <span className="truncate text-sm font-medium">{u.file.name}</span>
      <span className="row-span-2 flex gap-1">
        {u.error ? (<>
          {!u.fatal && <Button variant="outline" size="xs" onClick={onRetry}><RotateCw />Thử lại</Button>}
          <Button variant="ghost" size="icon-xs" aria-label={`Bỏ ${u.file.name} khỏi danh sách`} onClick={onDismiss}><X /></Button>
        </>) : <Button variant="ghost" size="xs" onClick={() => u.abort?.()}>Huỷ</Button>}
      </span>
      {u.error
        ? <span className="flex items-center gap-1 text-xs text-destructive"><AlertCircle className="size-3.5 shrink-0" />{u.error}</span>
        : <span className="grid gap-1.5"><span className="text-xs text-muted-foreground tabular">Đang tải lên {pct}% · {size(u.file.size)}</span><Progress value={pct} aria-label={`Tiến độ tải ${u.file.name}`} className="h-1" /></span>}
    </div>
  );
}

function ShareDialog({ page, link, onClose, onPassword }: { page: Page | null; link: string; onClose: () => void; onPassword: (p: Page) => void }) {
  return (
    <Dialog open={!!page} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Trang đã lên</DialogTitle>
          <DialogDescription>“{page?.name}” đã có link riêng. Gửi link này cho người cần xem, họ không cần tài khoản.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-1.5">
          <output aria-label="Link chia sẻ" className="flex h-10 min-w-0 flex-1 items-center truncate rounded-md border bg-background px-3 font-mono text-sm select-all">{link}</output>
          <Button size="lg" autoFocus onClick={() => copyText(link)}><Copy />Sao chép</Button>
        </div>
        {page && page.missingCount > 0 && (
          <p className="rounded-md border border-warn/40 bg-warn-soft p-3 text-[13px]">Trang gọi {page.missingCount} file không được tải lên (ảnh, CSS hoặc JS), người xem có thể thấy thiếu. Xem chi tiết ở tab Thông tin.</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => page && onPassword(page)}>Đặt mật khẩu</Button>
          <Button variant="outline" onClick={onClose}>Xong</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({ page, onClose, onSave }: { page: Page | null; onClose: () => void; onSave: (p: Page, pw: string) => Promise<boolean> }) {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPw(""); setErr(""); setShow(false); }, [page?.id]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!page) return;
    if (pw.length < 4) return setErr("Mật khẩu cần ít nhất 4 ký tự.");
    setBusy(true);
    const ok = await onSave(page, pw);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog open={!!page} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{page?.hasPass ? "Đổi mật khẩu cho link" : "Đặt mật khẩu cho link"}</DialogTitle>
            <DialogDescription>{page?.hasPass ? "Mật khẩu cũ hết tác dụng ngay. Người đã mở trang trước đó phải nhập mật khẩu mới." : "Người mở link phải nhập đúng mật khẩu mới xem được trang."}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="link-pw">Mật khẩu</Label>
            <div className="relative">
              <Input id="link-pw" type={show ? "text" : "password"} autoComplete="new-password" value={pw} aria-invalid={!!err} aria-describedby="link-pw-hint link-pw-err" className="pr-16"
                onChange={(e) => { setPw(e.target.value); setErr(""); }} autoFocus />
              <Button type="button" variant="ghost" size="xs" className="absolute top-1.5 right-1.5" aria-pressed={show} onClick={() => setShow((s) => !s)}>{show ? "Ẩn" : "Hiện"}</Button>
            </div>
            {err && <p id="link-pw-err" role="alert" className="flex gap-1.5 text-[13px] text-destructive"><AlertCircle className="mt-0.5 size-3.5" />{err}</p>}
            <p id="link-pw-hint" className="text-[13px] text-muted-foreground">Ít nhất 4 ký tự. Gửi mật khẩu qua kênh khác với link (gọi điện, tin nhắn riêng), để ai nhặt được link cũng không mở được.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Huỷ</Button>
            <Button disabled={busy}>{busy ? "Đang lưu…" : "Lưu mật khẩu"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
