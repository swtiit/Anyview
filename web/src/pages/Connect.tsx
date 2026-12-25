import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Copy, KeyRound, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CodeBlock, copyText, ErrorState, RowsSkeleton } from "@/components/common";
import { useConfirm } from "@/components/confirm";
import { TopBar } from "@/components/TopBar";
import { api } from "@/lib/api";
import { ago, fullDate } from "@/lib/format";
import type { ApiKey, Me } from "@/lib/types";
import { tr } from "@/lib/i18n";

// API keys, and how to use one from an AI agent or a script.
export default function Connect({ me }: { me: Me }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const q = useQuery({ queryKey: ["keys"], queryFn: () => api<{ keys: ApiKey[]; max: number }>("keys") });
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ key: ApiKey; secret: string } | null>(null); // shown until the person leaves this screen
  useEffect(() => { document.title = tr("Kết nối AI và API – Anyview", "AI and API access – Anyview"); }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setErr(tr("Đặt tên để sau này biết khoá này dùng ở đâu.", "Give the key a name, so you know later where it is used."));
    setBusy(true);
    try {
      const r = await api<{ key: ApiKey; secret: string }>("keys", { method: "POST", json: { name: name.trim() } });
      setMade(r);
      setName("");
      qc.setQueryData<{ keys: ApiKey[]; max: number }>(["keys"], (old) => old && { ...old, keys: [r.key, ...old.keys] });
    } catch (x) { setErr(x instanceof Error ? x.message : tr("Chưa tạo được khoá. Thử lại sau.", "Couldn't create the key. Try again in a moment.")); }
    setBusy(false);
  };
  const remove = async (k: ApiKey) => {
    if ((await confirm({ title: tr(`Thu hồi khoá “${k.name}”?`, `Revoke the key “${k.name}”?`), description: tr("Ứng dụng đang dùng khoá này ngừng đăng trang được ngay. Các trang đã đăng và link của chúng không đổi.", "Whatever uses this key can no longer publish, starting now. Pages already published and their links stay as they are."), confirmLabel: tr("Thu hồi khoá", "Revoke key"), destructive: true })) === false) return;
    try {
      await api(`keys/${k.id}`, { method: "DELETE" });
      qc.setQueryData<{ keys: ApiKey[]; max: number }>(["keys"], (old) => old && { ...old, keys: old.keys.filter((x) => x.id !== k.id) });
      if (made?.key.id === k.id) setMade(null);
      toast.success(tr(`Đã thu hồi khoá “${k.name}”.`, `Revoked the key “${k.name}”.`));
    } catch (x) { toast.error(x instanceof Error ? x.message : tr("Chưa thu hồi được. Thử lại sau.", "Couldn't revoke it. Try again in a moment.")); }
  };

  const secret = made?.secret ?? tr("av_KHOÁ_CỦA_BẠN", "av_YOUR_KEY"), at = location.origin;
  const mcp = (extra: object) => ({ ...extra, url: `${at}/mcp`, headers: { Authorization: `Bearer ${secret}` } });
  const ways = [
    ["claude", "Claude Code", tr("Chạy lệnh này một lần trong terminal. Sau đó bảo Claude: “Đăng file bao-cao.html lên Anyview rồi gửi tôi link”.", "Run this once in a terminal. Then tell Claude: “Publish report.html to Anyview and give me the link”."),
      `claude mcp add --scope user --transport http anyview ${at}/mcp --header "Authorization: Bearer ${secret}"`],
    ["cursor", "Cursor", tr("Thêm vào file ~/.cursor/mcp.json. Nếu file đã có mục mcpServers thì chỉ thêm phần anyview.", "Add this to ~/.cursor/mcp.json. If the file already has mcpServers, add only the anyview part."),
      JSON.stringify({ mcpServers: { anyview: mcp({}) } }, null, 2)],
    ["vscode", "VS Code", tr("Thêm vào file .vscode/mcp.json của dự án. Đừng commit file này vì trong đó có khoá.", "Add this to .vscode/mcp.json in your project. Don't commit that file: the key is in it."),
      JSON.stringify({ servers: { anyview: mcp({ type: "http" }) } }, null, 2)],
    ["curl", tr("Dòng lệnh", "Command line"), tr("Đăng một file .html. Kết quả trả về có “url” là link để gửi. Muốn thay file của trang đã có, đổi POST thành PUT và thêm mã trang vào cuối địa chỉ.", "Publishes one .html file. The “url” in the answer is the link to send. To replace the file of an existing page, change POST to PUT and add the page's id to the end of the address."),
      `curl -X POST ${at}/api/pages \\\n  -H "Authorization: Bearer ${secret}" \\\n  --data-binary @trang.html`],
  ] as const;

  return (
    <div className="grid h-full grid-rows-[52px_1fr]">
      <TopBar me={me} here={tr("Kết nối", "Connect")} />
      <main className="min-h-0 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-8 md:px-8">
          <h1 className="text-xl font-semibold tracking-tight">{tr("Đăng trang từ AI và dòng lệnh", "Publish from AI and the command line")}</h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">{tr("Với một khoá API, Claude Code, Cursor hay script của bạn tự đăng trang và trả lại link, không cần mở trình duyệt. Trang đăng kiểu này nằm chung danh sách với các trang khác của bạn.", "With an API key, Claude Code, Cursor or your own script can publish pages and hand back the link without opening a browser. Pages published this way sit in the same list as the rest.")}</p>

          <section className="mt-8" aria-labelledby="keys-h">
            <h2 id="keys-h" className="text-sm font-semibold">{tr("Khoá API", "API keys")}</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">{tr("Ai cầm khoá thì xem, đăng và thay được trang của bạn. Khoá không xoá được trang, không đổi được mật khẩu link hay tài khoản.", "Anyone holding a key can read, publish and replace your pages. A key can't delete pages or change link passwords or your account.")}</p>
            <form onSubmit={create} noValidate className="mt-3 flex flex-wrap items-start gap-2">
              <div className="min-w-56 flex-1">
                <Label htmlFor="key-name" className="sr-only">{tr("Tên khoá", "Key name")}</Label>
                <Input id="key-name" value={name} maxLength={60} placeholder={tr("Tên khoá, ví dụ Claude Code trên máy công ty", "Key name, e.g. Claude Code on my work laptop")} aria-invalid={!!err} aria-describedby="key-err" autoComplete="off"
                  onChange={(e) => { setName(e.target.value); setErr(""); }} />
                {err && <p id="key-err" role="alert" className="mt-1.5 flex gap-1.5 text-[13px] text-destructive"><AlertCircle className="mt-0.5 size-3.5 shrink-0" />{err}</p>}
              </div>
              <Button disabled={busy}><KeyRound />{busy ? tr("Đang tạo…", "Creating…") : tr("Tạo khoá", "Create key")}</Button>
            </form>

            {made && (
              <div role="status" className="mt-4 rounded-md border border-primary/40 bg-tint p-3">
                <p className="text-sm font-medium">{tr("Khoá “", "The key “")}{made.key.name}{tr("” chỉ hiện một lần này", "” is shown only this once")}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{tr("Chép ngay vào nơi cần dùng. Các lệnh bên dưới đã điền sẵn khoá. Rời trang này là không xem lại được, chỉ tạo khoá mới được.", "Copy it to where you need it now. The commands below already include it. Once you leave this page it can't be shown again; you can only create a new one.")}</p>
                <div className="mt-2.5 flex gap-1.5">
                  <output aria-label={tr("Khoá API", "API key")} className="flex h-9 min-w-0 flex-1 items-center rounded-md border bg-card px-3 font-mono text-[13px] select-all"><span className="truncate">{made.secret}</span></output>
                  <Button onClick={() => copyText(made.secret, tr("Đã sao chép khoá.", "Key copied."))}><Copy />{tr("Sao chép", "Copy")}</Button>
                </div>
              </div>
            )}

            <div className="mt-4 rounded-md border bg-card">
              {q.isPending ? <RowsSkeleton rows={2} />
                : q.isError ? <ErrorState title={tr("Không tải được danh sách khoá", "Couldn't load your keys")} error={q.error} onRetry={() => q.refetch()} />
                : !q.data.keys.length ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">{tr("Bạn chưa có khoá nào.", "You have no keys yet.")}</p>
                : (
                  <ul className="divide-y">
                    {q.data.keys.map((k) => (
                      <li key={k.id} className="flex items-center gap-3 px-4 py-2.5">
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="block truncate font-medium">{k.name}</span>
                          <span className="block text-[13px] text-muted-foreground"><span className="font-mono text-xs">av_…{k.hint}</span>{tr(" · tạo ", " · created ")}{fullDate(k.createdAt)} · {k.lastUsedAt ? tr(`dùng ${ago(k.lastUsedAt)}`, `used ${ago(k.lastUsedAt)}`) : tr("chưa dùng lần nào", "never used")}</span>
                        </span>
                        <Button variant="outline" size="sm" className="shrink-0 text-destructive hover:bg-danger-soft hover:text-destructive" onClick={() => remove(k)}><Trash2 />{tr("Thu hồi", "Revoke")}</Button>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          </section>

          <section className="mt-10" aria-labelledby="how-h">
            <h2 id="how-h" className="text-sm font-semibold">{tr("Cách nối", "How to connect")}</h2>
            <Tabs defaultValue="claude" className="mt-3 gap-3">
              <TabsList className="max-w-full justify-start">{ways.map(([id, label]) => <TabsTrigger key={id} value={id} className="flex-none px-2 sm:px-3">{label}</TabsTrigger>)}</TabsList>
              {ways.map(([id, , note, code]) => (
                <TabsContent key={id} value={id}>
                  <p className="mb-2.5 text-[13px] text-muted-foreground">{note}</p>
                  <CodeBlock text={code} copied={made ? tr("Đã sao chép, gồm cả khoá.", "Copied, key included.") : tr("Đã sao chép. Nhớ thay phần av_… bằng khoá của bạn.", "Copied. Remember to put your own key in place of av_…")} />
                </TabsContent>
              ))}
            </Tabs>
            <p className="mt-4 text-[13px] text-muted-foreground">{tr("Ứng dụng khác có hỗ trợ MCP qua HTTP cũng nối được: địa chỉ ", "Any other app that speaks MCP over HTTP works too: the address is ")}<span className="font-mono text-xs text-foreground">{at}/mcp</span>{tr(", kèm header Authorization như trên. Trang web claude.ai và ChatGPT chưa nối được vì chúng không cho điền khoá.", ", with the Authorization header shown above. The claude.ai and ChatGPT websites can't connect yet, because they have no place to enter a key.")}</p>
          </section>
        </div>
      </main>
    </div>
  );
}
