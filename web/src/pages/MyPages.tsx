import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useMatch, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ClipboardPaste, CodeXml, Copy, Download, ExternalLink, Eye, FilePlus2, MoreHorizontal, RefreshCw, RotateCw, Search, Trash2, Upload as UploadIcon, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cachedSource, copyText, EmptyState, ErrorState, primeSource, RowsSkeleton, StatusBadges, Thumb } from "@/components/common";
import { KindTag } from "@/components/kind";
import { useConfirm } from "@/components/confirm";
import { PasswordDialog, ShareDialog, type Sent } from "@/components/PageDialogs";
import { SourceDialog, type SourceJob } from "@/components/SourceDialog";
import { TopBar } from "@/components/TopBar";
import { api, ApiError, sendHtml, STALE } from "@/lib/api";
import { build, bundlesFrom, entriesFromDrop, entriesFromList, pasted, type Built, type Bundle, type Entry } from "@/lib/bundle";
import { KIND_NAME, kindOf, Refusal, sourceOf } from "@/lib/convert";
import { ago, fold, fullDate, isExpired, num, size } from "@/lib/format";
import { linkProof, MAX_BYTES, needsMark } from "@/lib/html";
import type { Me, Page } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PageDetail, type DetailActions } from "./PageDetail";

type Upload = { key: string; name: string; bundle?: Bundle; made?: Built; progress: number | null; error?: string; fatal?: boolean; abort?: () => void };
type Filter = "all" | "attention" | "pass" | "expiry";
type Sort = "new" | "old" | "name" | "size";

const readPref = <T,>(k: string, d: T): T => { try { return (localStorage.getItem(k) as T) || d; } catch { return d; } };
const writePref = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const needsAttention = (p: Page) => !!(p.hidden || p.missingCount || isExpired(p.expiresAt) || p.charsetNote);
const isDesktop = () => window.matchMedia("(min-width: 768px)").matches;
const EDIT_MAX = 2 * 1024 * 1024; // a textarea with more than this makes the browser crawl
const reason = (e: unknown) => (e instanceof Refusal || e instanceof ApiError ? e.message : "Không đọc được file. Chọn lại rồi thử lần nữa.");
const listed = (names: string[]) => names.slice(0, 3).join(", ") + (names.length > 3 ? ` và ${names.length - 3} file khác` : "");
const HAND_OPEN = "[role=dialog], [role=alertdialog]";

const dayNow = () => new Date().toISOString().slice(0, 10); // the server counts by UTC day too

export default function MyPages({ me }: { me: Me }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const pagesQ = useQuery({ queryKey: ["pages"], queryFn: () => api<{ pages: Page[] }>("pages").then((r) => r.pages) });
  const pages = pagesQ.data ?? [];
  const setPages = (fn: (p: Page[]) => Page[]) => qc.setQueryData<Page[]>(["pages"], (old) => fn(old ?? []));
  const putPage = (page: Page) => setPages((ps) => ps.map((x) => (x.id === page.id ? page : x)));

  // The open page lives in the address, so the browser's Back button returns to the list and a reload keeps your place.
  const navigate = useNavigate();
  const location = useLocation();
  const selectedId = useMatch("/trang/:id")?.params.id ?? null;
  const openPage = (id: string, replace = false) => navigate(`/trang/${id}`, { replace, state: replace ? location.state : { fromList: true } });
  const closePage = () => (location.state?.fromList ? navigate(-1) : navigate("/", { replace: true }));
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>(() => readPref("treo.filter", "all"));
  const [sort, setSort] = useState<Sort>(() => readPref("treo.sort", "new"));
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [today, setToday] = useState(me.usage.today);
  const countedOn = useRef(dayNow()); // a tab left open overnight leaves the count to the server
  const [replacing, setReplacing] = useState<{ id: string; name: string; progress: number } | null>(null);
  const [drop, setDrop] = useState<"list" | "detail" | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [pwFor, setPwFor] = useState<Page | null>(null);
  const [source, setSource] = useState<SourceJob | null>(null);
  const replaceTarget = useRef<Page | null>(null);
  const cancelled = useRef(new Set<string>());
  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const link = (p: Page) => `${me.viewOrigin}/${p.id}`;
  const used = pages.reduce((s, p) => s + p.size, 0);
  const typed = useDeferredValue(q);
  const visible = useMemo(() => {
    const t = fold(typed.trim());
    let list = pages.filter((p) => !t || fold(`${p.name} ${p.file}`).includes(t));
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
  }, [pages, typed, filter, sort]);
  const selected = pages.find((p) => p.id === selectedId) ?? null;

  // Desktop always shows a page; pick the first one once the list arrives.
  useEffect(() => {
    if (!selected && visible[0] && isDesktop()) openPage(visible[0].id, true);
  }, [selected, visible]);
  useEffect(() => { document.title = selected ? `${selected.name} – Anyview` : "Anyview"; }, [selected?.name]);
  useEffect(() => { writePref("treo.filter", filter); }, [filter]);
  useEffect(() => { writePref("treo.sort", sort); }, [sort]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=dialog]")) { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === "Escape" && selected && !isDesktop() && !document.querySelector(`${HAND_OPEN}, [role=menu]`)) closePage();
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  });
  const sending = !!replacing || uploads.some((u) => !u.error);
  useEffect(() => {
    if (!sending) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault(); // the browser asks before closing the tab
    addEventListener("beforeunload", f);
    return () => removeEventListener("beforeunload", f);
  }, [sending]);

  useEffect(() => {
    const f = () => pagesQ.refetch();
    addEventListener(STALE, f);
    return () => removeEventListener(STALE, f);
  }, [pagesQ.refetch]);

  /* ---------- uploads ---------- */
  // The server decides; this only saves sending megabytes to hear no. `was` is the size of the file being replaced.
  function check(bytes: number, was?: number) {
    if (bytes > MAX_BYTES) return `Trang nặng ${size(bytes)}, vượt giới hạn 10 MB.`;
    if (was === undefined && me.limits.pages && pages.length >= me.limits.pages) return `Mỗi tài khoản giữ tối đa ${me.limits.pages} trang. Xoá bớt trang cũ rồi thử lại.`;
    if (used - (was ?? 0) + bytes > me.limits.bytes) return `Tài khoản sẽ vượt ${size(me.limits.bytes)}. Xoá bớt trang cũ rồi thử lại.`;
    if (me.limits.perDay && today >= me.limits.perDay && dayNow() === countedOn.current) return `Hôm nay đã tải lên ${me.limits.perDay} lần, mức tối đa mỗi ngày. Thử lại sau 7 giờ sáng mai.`;
    return null;
  }
  const patchUpload = (key: string, v: Partial<Upload> | null) =>
    setUploads((us) => v === null ? us.filter((u) => u.key !== key) : us.map((u) => (u.key === key ? { ...u, ...v } : u)));
  const cancel = (u: Upload) => { cancelled.current.add(u.key); u.abort?.(); patchUpload(u.key, null); };

  async function addEntries(entries: Entry[]) {
    let got: Awaited<ReturnType<typeof bundlesFrom>>;
    try { got = await bundlesFrom(entries); } catch (e) { return void toast.error(reason(e)); }
    const { bundles, skipped } = got, many = bundles.length;
    if (many > 5 && (await confirm({ title: `Tải lên ${many} trang?`, description: "Mỗi file thành một trang có link riêng.", confirmLabel: `Tải lên ${many} trang` })) === false) return;
    const strange = skipped.filter((n) => !kindOf(n)), unused = skipped.filter((n) => kindOf(n));
    if (strange.length) toast.warning(`Chưa mở được ${listed(strange)} nên không tải lên.`);
    if (unused.length) toast.warning(`Không trang nào dùng ${listed(unused)} nên không tải lên.`);
    await sendAll(bundles.map((bundle) => ({ key: crypto.randomUUID(), name: bundle.name, bundle, progress: null })));
  }
  const pasteNew = (initial = "") => setSource({
    title: "Dán nội dung", description: "Nội dung này thành một trang mới có link riêng. Nhận HTML, Markdown, React, bảng CSV, JSON và mã nguồn.", initial, saveLabel: "Tạo trang",
    save: async (text, kind) => {
      try {
        const made = await build(pasted(kind, text)), bad = check(made.bytes);
        if (bad) return bad;
        const { status, data } = await sendHtml("POST", "/api/pages", made.html, made.meta, () => {}).done;
        if (status === 401) return "Phiên đăng nhập đã hết. Đăng nhập lại ở một tab khác rồi thử lần nữa.";
        if (status !== 201 || !data?.page) return data?.error || "Chưa tạo được trang. Kiểm tra mạng rồi thử lại.";
        added(data.page, made.html);
        announce([{ page: data.page, note: "" }]);
        return null;
      } catch (e) { return reason(e); }
    },
  });
  function added(page: Page, html: string) {
    primeSource(page.id, page.version, html);
    setPages((ps) => [page, ...ps]);
    setToday((n) => n + 1);
  }
  // Three at a time: converting keeps whole files in memory.
  async function sendAll(list: Upload[]) {
    setUploads((us) => [...list, ...us]);
    const waiting = [...list], done: Sent[] = [];
    const lane = async () => { for (let u = waiting.shift(); u; u = waiting.shift()) { const r = await send(u); if (r) done.push(r); } };
    await Promise.all([lane(), lane(), lane()]);
    announce(done);
  }
  function announce(done: Sent[]) {
    if (!done.length) return;
    if (isDesktop()) openPage(done[0].page.id, true);
    if (done.length === 1) return setSent(done[0]);
    toast.success(`Đã tải lên ${done.length} trang.`, { action: { label: "Sao chép link", onClick: () => copyText(done.map(({ page }) => `${page.name}\n${link(page)}`).join("\n\n"), `Đã sao chép ${done.length} link.`) } });
  }
  async function send(u: Upload): Promise<Sent | null> {
    const fail = (error: string, fatal = false) => { patchUpload(u.key, { error, fatal, abort: undefined }); return null; };
    if (cancelled.current.has(u.key)) return null;
    patchUpload(u.key, { progress: null, error: undefined });
    let made: Built;
    try { made = u.made ?? await build(u.bundle!); } catch (e) { return fail(reason(e), e instanceof Refusal); }
    if (cancelled.current.has(u.key)) return null;
    const bad = check(made.bytes);
    if (bad) return fail(made.inlined ? `Đã gộp ${made.inlined} file đi kèm. ${bad}` : bad, true);
    const req = sendHtml("POST", "/api/pages", made.html, made.meta, (progress) => patchUpload(u.key, { progress }));
    patchUpload(u.key, { abort: req.abort, progress: 0 });
    const { status, data } = await req.done;
    if (status === -1) return null;
    if (status === 401) { qc.setQueryData(["me"], null); return null; }
    if (status !== 201 || !data?.page) {
      return fail(data?.error || (status ? `Tải lên không được (lỗi ${status}).` : "Mất kết nối khi tải lên."), [403, 413, 429, 507].includes(status));
    }
    const page: Page = data.page;
    added(page, made.html);
    patchUpload(u.key, null);
    const did = [u.bundle && u.bundle.kind === "html" && u.bundle.pages.length > 1 && `gộp ${u.bundle.pages.length} trang liên kết nhau vào một link`, made.inlined && `đưa ${made.inlined} file đi kèm vào trang`, made.shrunk && `thu nhỏ ${made.shrunk} ảnh cho vừa 10 MB`].filter(Boolean);
    return { page, note: did.length ? `Đã ${did.join(", ")}.` : "" };
  }

  // Dropped on the open page it could have been meant as a new one, so that way asks first; "Thay file" was already a choice.
  async function replaceWith(p: Page, entries: Entry[], ask: boolean) {
    try {
      const { bundles } = await bundlesFrom(entries);
      if (bundles.length > 1) return void toast.error(`Trong đó có ${bundles.length} trang. Chọn đúng một file để thay trang này.`);
      const made = await build(bundles[0]);
      if (ask && (await confirm({
        title: `Thay nội dung “${p.name}”?`,
        description: `Ai mở link ${link(p).replace(/^https?:\/\//, "")} từ giờ sẽ thấy ${bundles[0].name}. Link, mật khẩu và hạn dùng giữ nguyên. Bản đang dùng được cất vào “Các bản trước”.`,
        confirmLabel: "Thay file",
      })) === false) return;
      const wrong = await sendReplacement(p, made);
      if (wrong) toast.error(wrong);
    } catch (e) { toast.error(reason(e)); }
  }
  // Resolves to what went wrong, or null.
  async function sendReplacement(p: Page, made: Built, version?: number): Promise<string | null> {
    const bad = check(made.bytes, p.size);
    if (bad) return bad;
    setReplacing({ id: p.id, name: made.meta.file, progress: 0 });
    const { status, data } = await sendHtml("PUT", `/api/pages/${p.id}`, made.html, { ...made.meta, version }, (progress) => setReplacing((r) => r && { ...r, progress })).done;
    setReplacing(null);
    if (status === 401) return "Phiên đăng nhập đã hết. Đăng nhập lại ở một tab khác rồi thử lần nữa.";
    if (status === 409) pagesQ.refetch();
    if (status !== 200 || !data?.page) return data?.error || "Chưa lưu được. Kiểm tra mạng rồi thử lại.";
    const now: Page = data.page;
    primeSource(now.id, now.version, made.html);
    putPage(now);
    setToday((n) => n + 1);
    const action = { label: "Hoàn tác", onClick: () => restore(now, now.version - 1) };
    if (now.missingCount) toast.warning(`Đã thay file, nhưng trang gọi ${now.missingCount} file không có.`, { action });
    else toast.success("Đã lưu bản mới. Link vẫn như cũ.", { action });
    return null;
  }
  async function restore(p: Page, version: number) {
    try {
      putPage((await api<{ page: Page }>(`pages/${p.id}/versions/${version}/restore`, { method: "POST" })).page);
      toast.success(`Đã quay lại bản ${version}. Link vẫn như cũ.`);
      return true;
    } catch (e) { toast.error(reason(e)); return false; }
  }
  // A page made from Markdown, a table… is edited as that, not as the HTML it became.
  async function editSource(p: Page) {
    if (p.size > EDIT_MAX) return toast.error(`Trang nặng ${size(p.size)}, quá lớn để sửa ở đây. Sửa file trên máy rồi bấm “Thay file”.`);
    try {
      const html = await cachedSource(p.id, p.version), src = sourceOf(html), kind = src?.kind ?? "html";
      setSource({
        title: `Sửa “${p.name}”`, description: `${KIND_NAME[kind]}. Lưu xong, ai mở link sẽ thấy bản mới. Link, mật khẩu và hạn dùng giữ nguyên.`, initial: src?.text ?? html, saveLabel: "Lưu bản mới", kind,
        save: async (text) => {
          try { return await sendReplacement(p, await build(pasted(kind, text, src?.name ?? (p.file || "trang.html"))), p.version); } catch (e) { return reason(e); }
        },
      });
    } catch { toast.error("Chưa tải được mã của trang. Thử lại sau."); }
  }

  /* ---------- page actions ---------- */
  async function patch(p: Page, body: object, msg?: string, undo?: (r: any) => { label: string; onClick: () => void } | undefined) {
    try {
      const r = await api<{ page: Page; prevPass: unknown }>(`pages/${p.id}`, { method: "PATCH", json: body });
      putPage(r.page);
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
        ? `“${one.name}” sẽ bị xoá cùng các bản trước của nó, link ${link(one).replace(/^https?:\/\//, "")} ngừng hoạt động. Không hoàn tác được.`
        : `${names.length} trang sẽ bị xoá cùng các bản trước của chúng, cả ${names.length} link ngừng hoạt động. Không hoàn tác được.`,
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
      if (selectedId && gone.has(selectedId)) { if (next && isDesktop()) openPage(next, true); else closePage(); }
      const kept = ids.length - r.deleted.length; // pages taken down for a violation can't be deleted by their owner
      if (kept) toast.warning(`Đã xoá ${r.deleted.length} trang. ${kept} trang đã bị gỡ vì vi phạm nên không xoá được.`);
      else toast.success(one ? `Đã xoá “${one.name}”.` : `Đã xoá ${r.deleted.length} trang.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Xoá không được. Thử lại sau.");
    }
  }
  async function download(p: Page, original = false) {
    try {
      const html = await cachedSource(p.id, p.version), src = original ? sourceOf(html) : null;
      if (original && !src) return void toast.error("Trang này gộp từ nhiều file nên không còn file gốc. Tải trang dạng .html thay thế.");
      const mark = src ? src.kind === "table" : needsMark(html); // Excel only reads Vietnamese right with a byte order mark
      const a = Object.assign(document.createElement("a"), {
        href: URL.createObjectURL(new Blob([mark ? "\ufeff" : "", src?.text ?? html], { type: "text/plain;charset=utf-8" })),
        download: src?.name ?? (/\.html?$/i.test(p.file) ? p.file : `${p.name}.html`),
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch { toast.error("Chưa tải được file về. Thử lại sau."); }
  }
  const pickReplacement = (p: Page) => { replaceTarget.current = p; replaceRef.current?.click(); };
  const actionsFor = (p: Page): DetailActions => ({
    rename: async (name) => !!(await patch(p, { name }, "Đã đổi tên.")),
    remove: () => removeIds([p.id]),
    replace: () => pickReplacement(p),
    restore: (version) => restore(p, version),
    editSource: () => editSource(p),
    download: (original) => download(p, original),
    setPassword: () => setPwFor(p),
    clearPassword: () => patch(p, { clearPass: true }, "Đã bỏ mật khẩu. Ai có link đều xem được.",
      (r) => r.prevPass ? { label: "Hoàn tác", onClick: () => patch(p, { restorePass: r.prevPass }, "Đã đặt lại mật khẩu cũ.") } : undefined),
    setExpiry: (expiresAt) => {
      const old = p.expiresAt;
      patch(p, { expiresAt }, expiresAt ? `Link hết hạn lúc ${fullDate(expiresAt)}.` : "Link không còn hạn dùng.",
        () => ({ label: "Hoàn tác", onClick: () => patch(p, { expiresAt: old }, "Đã trả lại hạn dùng cũ.") }));
    },
    back: closePage,
  });

  /* ---------- drag and drop: list side makes new pages, an open page gets its file replaced ---------- */
  const dropTimer = useRef(0);
  useEffect(() => {
    // Browsers repeat dragover while files hover, so silence means they left, however they left.
    const hover = (at: "list" | "detail" | null) => { clearTimeout(dropTimer.current); setDrop(at); if (at) dropTimer.current = window.setTimeout(() => setDrop(null), 700); };
    const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types || [])].includes("Files");
    const where = (e: DragEvent) => (detailRef.current?.contains(e.target as Node) && selected && !selected.hidden ? "detail" : "list");
    const over = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); hover(where(e)); };
    const framed = (e: MessageEvent) => { if (e.data?.anyviewDrag && selected && !selected.hidden && detailRef.current?.querySelector("iframe")?.contentWindow === e.source) hover("detail"); };
    const dropped = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); hover(null);
      if (document.querySelector(HAND_OPEN)) return;
      const target = where(e) === "detail" ? selected : null;
      entriesFromDrop(e.dataTransfer!).then((entries) => (target ? replaceWith(target, entries, true) : addEntries(entries)), (x) => toast.error(reason(x)));
    };
    // Ctrl/⌘+V anywhere outside a text box: copied files upload, copied text opens in the paste dialog.
    const pasting = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea, [contenteditable]") || document.querySelector(HAND_OPEN)) return;
      const files = [...(e.clipboardData?.files ?? [])], text = e.clipboardData?.getData("text/plain") ?? "";
      const picture = files.length === 1 && files[0].name === "image.png" && text.trim() && text.trim() !== "image.png"; // Excel and Word add a picture of the text
      if (files.length && !picture) { e.preventDefault(); addEntries(entriesFromList(files)); }
      else if (text.trim()) { e.preventDefault(); pasteNew(text); }
    };
    addEventListener("dragenter", over); addEventListener("dragover", over); addEventListener("message", framed); addEventListener("drop", dropped); addEventListener("paste", pasting);
    return () => { removeEventListener("dragenter", over); removeEventListener("dragover", over); removeEventListener("message", framed); removeEventListener("drop", dropped); removeEventListener("paste", pasting); };
  });

  /* ---------- view ---------- */
  const empty = pagesQ.isSuccess && !pages.length && !uploads.length;
  const allVisibleChecked = visible.length > 0 && visible.every((p) => checked.has(p.id));
  const toggle = (id: string) => setChecked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const selecting = checked.size > 0;
  const picker = (use: (list: Entry[]) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { const list = entriesFromList(e.target.files ?? []); e.target.value = ""; if (list.length) use(list); };
  const hidden = { type: "file", multiple: true, className: "sr-only", tabIndex: -1, "aria-hidden": true } as const;
  const add = (
    <div className="flex gap-2">
      <Button className={cn(WALL_CTA, "flex-1")} onClick={() => fileRef.current?.click()}><UploadIcon />Tải file lên</Button>
      <Button className={WALL_SIDE} onClick={() => pasteNew()}><ClipboardPaste />Dán nội dung</Button>
    </div>
  );
  const folder = <button type="button" className="font-semibold underline underline-offset-3 hover:decoration-2" onClick={() => folderRef.current?.click()}>chọn cả thư mục</button>;

  return (
    <div className="grid h-full grid-rows-[52px_1fr]">
      <TopBar me={me} usage={{ bytes: used, pages: pages.length, today }} />
      <input ref={fileRef} {...hidden} onChange={picker(addEntries)} />
      <input ref={folderRef} {...hidden} {...{ webkitdirectory: "" }} onChange={picker(addEntries)} />
      <input ref={replaceRef} {...hidden} onChange={picker((list) => { if (replaceTarget.current) replaceWith(replaceTarget.current, list, false); })} />

      {empty ? (
        <main className="relative min-h-0 overflow-y-auto bg-wall text-wall-ink">
          <div className="mx-auto grid min-h-full max-w-6xl content-center items-center gap-x-14 gap-y-10 px-5 py-10 md:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <div>
              <h1 className="text-[clamp(2.5rem,5.2vw,4.25rem)] leading-[1.08] font-extrabold tracking-[-.035em] text-balance">Thả file vào, gửi link đi</h1>
              <p className="mt-5 mb-7 max-w-md text-lg">Người nhận bấm link là xem được ngay trên trình duyệt, không cần tài khoản hay cài gì thêm.</p>
              <div className="flex flex-wrap gap-2.5">
                <Button className={cn(WALL_CTA, "h-12 text-base has-[>svg]:px-6")} onClick={() => fileRef.current?.click()}><UploadIcon />Tải file lên</Button>
                <Button className={cn(WALL_SIDE, "h-12 text-base has-[>svg]:px-5")} onClick={() => pasteNew()}><ClipboardPaste />Dán nội dung</Button>
              </div>
              <p className="mt-5 max-w-md text-sm pointer-coarse:hidden">Trang có ảnh, CSS, JS riêng thì thả cả thư mục, file .zip, hoặc {folder}: tất cả gộp vào một trang. Nhận cả JSON, ảnh và mã nguồn.</p>
            </div>
            <Suspense fallback={<div className="h-80 md:h-[584px]" />}><Demo /></Suspense>
          </div>
          {drop && <DropHint active icon={FilePlus2} title="Thả để tạo trang mới" />}
        </main>
      ) : (
        <div className="grid min-h-0 md:grid-cols-[minmax(300px,380px)_1fr]">
          <aside className={cn("relative flex min-h-0 flex-col border-r bg-card", selected && "hidden md:flex")} aria-label="Trang của bạn">
            <div className="mb-3 bg-wall p-3 text-wall-ink">
              {add}
              <p className="mt-2 text-xs pointer-coarse:hidden">Hoặc thả, dán file vào đây, {folder}</p>
            </div>

            {pages.length > 0 && (selecting ? (
              <div className="mx-3 mb-2.5 flex h-8 items-center gap-1.5 rounded-md bg-foreground px-1.5 text-background">
                <Button variant="ghost" size="icon-xs" aria-label="Bỏ chọn" className="text-background hover:bg-background/15 hover:text-background" onClick={() => setChecked(new Set())}><X /></Button>
                <span className="mr-auto text-[13px] font-medium tabular">Đã chọn {checked.size}</span>
                <Button variant="ghost" size="xs" className="text-background hover:bg-background/15 hover:text-background" onClick={() => copyText(pages.filter((p) => checked.has(p.id)).map(link).join("\n"), `Đã sao chép ${checked.size} link.`)}><Copy />Sao chép link</Button>
                <Button variant="destructive" size="xs" onClick={() => removeIds([...checked])}><Trash2 />Xoá</Button>
              </div>
            ) : (
              <div className="grid grid-cols-[1fr_auto_auto] gap-1.5 px-3 pb-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground" />
                  <Label htmlFor="q" className="sr-only">Tìm theo tên</Label>
                  <Input id="q" ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm trang" title="Phím tắt: /" className="h-8 pl-8 text-base md:text-[13px]" />
                </div>
                <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
                  <SelectTrigger size="sm" className="h-8 text-[13px]" aria-label="Lọc"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tất cả</SelectItem><SelectItem value="attention">Cần chú ý</SelectItem>
                    <SelectItem value="pass">Có mật khẩu</SelectItem><SelectItem value="expiry">Có hạn dùng</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
                  <SelectTrigger size="sm" className="h-8 text-[13px]" aria-label="Sắp xếp"><SelectValue /></SelectTrigger>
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
                <span className="tabular" aria-live="polite">{q || filter !== "all" ? `${visible.length} / ${pages.length} trang` : `${pages.length} trang`}</span>
                {(q || filter !== "all") && <Button variant="link" size="xs" className="ml-auto h-auto p-0 text-xs" onClick={() => { setQ(""); setFilter("all"); }}>Xem tất cả</Button>}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto border-t" aria-busy={pagesQ.isPending}>
              {uploads.map((u) => <UploadRow key={u.key} u={u} onRetry={() => send(u).then((r) => announce(r ? [r] : []))} onCancel={() => cancel(u)} />)}
              {pagesQ.isPending ? <RowsSkeleton rows={4} />
                : pagesQ.isError ? <ErrorState title="Không tải được danh sách trang" error={pagesQ.error} onRetry={() => pagesQ.refetch()} />
                : pages.length > 0 && !visible.length ? (
                  <EmptyState icon={Search} title="Không có trang nào khớp" action={<Button variant="outline" onClick={() => { setQ(""); setFilter("all"); }}>Xem tất cả {pages.length} trang</Button>}>
                    {q ? `Không có trang nào tên “${q}”${filter !== "all" ? " trong bộ lọc này" : ""}.` : "Bộ lọc này chưa có trang nào."}
                  </EmptyState>
                ) : visible.map((p) => (
                  <div key={p.id} aria-current={p.id === selectedId} className={cn("group flex items-center gap-1 border-b pr-1.5 [contain-intrinsic-size:auto_65px] [content-visibility:auto] hover:bg-background", p.id === selectedId && "bg-tint shadow-[inset_3px_0_0_var(--primary)] hover:bg-tint", checked.has(p.id) && "bg-accent")}>
                    <Checkbox aria-label={`Chọn ${p.name}`} checked={checked.has(p.id)} onCheckedChange={() => toggle(p.id)}
                      className={cn("ml-3 shrink-0 transition-opacity", !selecting && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100")} />
                    <button className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-1 pl-2 text-left" onClick={() => { if (selecting) return toggle(p.id); openPage(p.id, isDesktop()); }}>
                      <Thumb page={p} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{p.name}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <KindTag file={p.file} />
                          <span className="tabular">{size(p.size)}</span>
                          <span title={p.updatedAt ? `Thay file ${fullDate(p.updatedAt)}` : `Tải lên ${fullDate(p.createdAt)}`}>{ago(p.updatedAt || p.createdAt)}</span>
                          {p.views > 0 && <span className="flex items-center gap-1 tabular" title={`${num(p.views)} lượt mở${p.lastViewAt ? `, gần nhất ${ago(p.lastViewAt)}` : ""}`}><Eye className="size-3" aria-hidden="true" />{num(p.views)}<span className="sr-only"> lượt mở</span></span>}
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
                        <DropdownMenuItem disabled={!!p.hidden} onSelect={() => editSource(p)}><CodeXml />Sửa nội dung</DropdownMenuItem>
                        <DropdownMenuItem disabled={!!p.hidden} onSelect={() => pickReplacement(p)}><RefreshCw />Thay file</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => download(p)}><Download />Tải về máy</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" disabled={!!p.hidden} onSelect={() => removeIds([p.id])}><Trash2 />Xoá trang</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ))}
            </div>
            {drop && <DropHint active={drop === "list"} icon={FilePlus2} title="Thả vào đây để tạo trang mới" />}
          </aside>

          <section ref={detailRef} aria-label="Chi tiết trang" className={cn("relative min-h-0 min-w-0", selected ? "fixed inset-0 z-20 bg-background md:relative md:z-auto" : "hidden md:block")}>
            {selected ? (
              <PageDetail page={selected} link={link(selected)} actions={actionsFor(selected)} replacing={replacing?.id === selected.id ? replacing : null} />
            ) : (
              <div className="grid h-full place-items-center bg-muted">
                {pagesQ.isSuccess && pages.length > 0 && <EmptyState icon={Eye} title="Chọn một trang để xem">Bấm vào một trang ở danh sách bên trái.</EmptyState>}
              </div>
            )}
            {drop && selected && !selected.hidden && <DropHint active={drop === "detail"} icon={RefreshCw} title="Thả vào đây để thay nội dung trang này" note="Link, mật khẩu và hạn dùng giữ nguyên" />}
          </section>
        </div>
      )}

      <ShareDialog sent={sent} link={sent ? link(sent.page) : ""} onClose={() => setSent(null)} onPassword={(p) => { setSent(null); setPwFor(p); }} />
      <SourceDialog job={source} onClose={() => setSource(null)} />
      <PasswordDialog page={pwFor} onClose={() => setPwFor(null)} onSave={async (p, pw) => !!(await patch(p, { pass: await linkProof(pw) }, p.hasPass ? "Đã đổi mật khẩu link." : "Đã đặt mật khẩu. Nhớ gửi mật khẩu cho người nhận."))} />
    </div>
  );
}

const Demo = lazy(() => import("@/components/Wall"));
const WALL_CTA = "bg-wall-cta text-wall-cta-ink hover:bg-wall-cta/90 focus-visible:ring-wall-ink";
const WALL_SIDE = "border-2 border-wall-ink bg-transparent text-wall-ink hover:bg-wall-ink/10 focus-visible:ring-wall-ink";

function DropHint({ active, icon: Icon, title, note }: { active: boolean; icon: React.ElementType; title: string; note?: string }) {
  return (
    <div className={cn("absolute inset-1.5 z-10 grid place-items-center rounded-lg border-2 border-dashed p-4 text-center transition-colors", active ? "border-primary bg-tint/95" : "border-input bg-card/85 text-muted-foreground")}>
      <div><Icon className={cn("mx-auto mb-2 size-6", active && "text-primary")} /><p className="font-semibold">{title}</p>{note && <p className="text-sm text-muted-foreground">{note}</p>}</div>
    </div>
  );
}

function UploadRow({ u, onRetry, onCancel }: { u: Upload; onRetry: () => void; onCancel: () => void }) {
  const pct = Math.round((u.progress ?? 0) * 100);
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 border-b px-4 py-2.5">
      <span className="truncate text-sm font-medium">{u.name}</span>
      <span className="flex gap-1">
        {u.error && !u.fatal && <Button variant="outline" size="xs" onClick={onRetry}><RotateCw />Thử lại</Button>}
        {u.error ? <Button variant="ghost" size="icon-xs" aria-label={`Bỏ ${u.name} khỏi danh sách`} onClick={onCancel}><X /></Button>
          : <Button variant="ghost" size="xs" onClick={onCancel}>Huỷ</Button>}
      </span>
      {u.error
        ? <span role="alert" className="col-span-2 flex gap-1.5 text-xs text-destructive"><AlertCircle className="mt-px size-3.5 shrink-0" /><span className="min-w-0 break-words">{u.error}</span></span>
        : <span className="col-span-2 grid gap-1.5"><span className="text-xs text-muted-foreground tabular">{u.progress === null ? "Đang chuẩn bị" : `Đang tải lên ${pct}%`}</span><Progress value={pct} aria-label={`Tiến độ tải ${u.name}`} className="h-1" /></span>}
    </div>
  );
}
