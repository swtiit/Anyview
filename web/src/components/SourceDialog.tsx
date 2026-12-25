import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useConfirm } from "@/components/confirm";
import { KIND_NAME, sniff, type Kind } from "@/lib/convert";
import { size } from "@/lib/format";
import { tr } from "@/lib/i18n";

export type SourceJob = {
  title: string;
  description: string;
  initial: string;
  saveLabel: string;
  /** What is being edited. Left out for new text: then it is guessed, and the person can correct the guess. */
  kind?: Kind;
  /** Resolves to what went wrong, or null once it is saved. Until then the text stays on screen. */
  save: (text: string, kind: Kind) => Promise<string | null>;
};
const KINDS = (Object.keys(KIND_NAME) as Kind[]).filter((k) => k !== "image");

// One place to type or paste: for a new page, and for a quick fix to an existing one.
export function SourceDialog({ job, onClose }: { job: SourceJob | null; onClose: () => void }) {
  const confirm = useConfirm();
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Kind | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setText(job?.initial ?? ""); setPicked(null); setErr(""); setBusy(false); }, [job]);
  const seen = useDeferredValue(text), guess = useMemo(() => sniff(seen), [seen]);
  const kind = job?.kind ?? picked ?? guess.kind;

  const close = async () => {
    if (busy) return;
    if (job && text !== job.initial && text.trim() && (await confirm({ title: tr("Bỏ phần đang sửa?", "Discard your changes?"), description: tr("Nội dung bạn vừa nhập chưa được lưu.", "What you just typed hasn't been saved."), confirmLabel: tr("Bỏ", "Discard"), destructive: true })) === false) return;
    onClose();
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !job) return;
    if (!text.trim()) return setErr(tr("Chưa có nội dung nào.", "There's nothing here yet."));
    if (job.kind && text === job.initial) return onClose();
    const now = sniff(text), k = job.kind ?? picked ?? now.kind;
    if (k === "html" && !/<[a-z!]/i.test(text)) return setErr(tr("Đây chưa phải mã HTML: không thấy thẻ nào, ví dụ <h1> hay <p>.", "This isn't HTML yet: there are no tags in it, such as <h1> or <p>."));
    setBusy(true);
    setErr("");
    // The ``` fence around a copied answer comes off, unless the person says it is Markdown they want to show.
    const wrong = await job.save(job.kind || (picked === "md" && now.kind !== "md") ? text : now.text, k).catch(() => tr("Có lỗi khi lưu. Thử lại sau.", "Something went wrong while saving. Try again in a moment."));
    setBusy(false);
    if (wrong) setErr(wrong); else onClose();
  };

  return (
    <Dialog open={!!job} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-3xl">
        <form onSubmit={submit} className="grid min-w-0 gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{job?.title}</DialogTitle>
            <DialogDescription>{job?.description}</DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="src" className="sr-only">{tr("Nội dung", "Content")}</Label>
            <textarea id="src" autoFocus value={text} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" placeholder={tr("Dán vào đây", "Paste here")}
              aria-invalid={!!err} aria-describedby="src-note" onChange={(e) => { setText(e.target.value); setErr(""); }}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit(); }}
              className="h-[min(52dvh,520px)] w-full resize-none rounded-md border border-input bg-background p-3 font-mono text-base leading-6 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-[13px] md:leading-5" />
            <div className="flex min-h-8 items-center gap-3 text-[13px]">
              <p id="src-note" className="min-w-0 flex-1 text-muted-foreground">
                {err ? <span role="alert" className="flex gap-1.5 text-destructive"><AlertCircle className="mt-0.5 size-3.5 shrink-0" /><span className="min-w-0 break-words">{err}</span></span>
                  : text ? <span className="tabular">{size(new Blob([seen]).size)}</span>
                  : tr("Ví dụ câu trả lời của ChatGPT, Claude, hay một bảng chép từ Excel.", "For example an answer from ChatGPT or Claude, or a table copied from Excel.")}
              </p>
              {!job?.kind && text.trim() && (
                <div className="flex shrink-0 items-center gap-2">
                  <Label htmlFor="src-kind" className="font-normal text-muted-foreground">{picked ? tr("Loại", "Type") : tr("Nhận ra là", "Detected as")}</Label>
                  <Select value={kind} onValueChange={(v) => { setPicked(v as Kind); setErr(""); }}>
                    <SelectTrigger id="src-kind" size="sm" className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
                    <SelectContent>{KINDS.map((k) => <SelectItem key={k} value={k}>{KIND_NAME[k]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>{tr("Huỷ", "Cancel")}</Button>
            <Button disabled={busy}>{busy ? tr("Đang lưu…", "Saving…") : job?.saveLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
