import { useEffect, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { build, pasted } from "@/lib/bundle";
import { KIND_COLOR } from "@/components/kind";
import type { Kind } from "@/lib/convert";
import { previewDoc } from "@/lib/preview";
import { cn } from "@/lib/utils";
import { SAMPLES } from "@/lib/samples";

// The start screen's right half: a small file, and next to it what the recipient gets. Not a picture of it: the sample
// goes through the same conversion as an upload, so it can be scrolled, filtered and clicked.
export default function Demo({ className }: { className?: string }) {
  const [at, setAt] = useState(0);
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const made = useRef(new Map<number, string>());
  const sample = SAMPLES[at];
  useEffect(() => {
    let on = true;
    setFailed(false);
    setHtml(made.current.get(at) ?? null);
    if (!made.current.has(at)) build(pasted(sample.kind, sample.text, sample.file)).then((b) => { made.current.set(at, b.html); if (on) setHtml(b.html); }, () => on && setFailed(true));
    return () => { on = false; };
  }, [at]);
  return (
    <div className={cn("flex min-w-0 flex-col", className)}>
      <div role="group" aria-label="Xem thử từng loại file" className="flex flex-wrap gap-1.5">
        {SAMPLES.map((s, i) => (
          <button key={s.file} type="button" aria-pressed={i === at} onClick={() => setAt(i)} style={i === at ? { background: KIND_COLOR[s.kind as Kind], color: "#fff" } : undefined}
            className="h-9 rounded-md bg-card px-3.5 text-sm font-semibold text-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-wall-ink">{s.label}</button>
        ))}
      </div>
      <div className="relative mt-3 min-h-0 flex-1 md:pb-24 lg:pl-16">
        <figure className="flex h-80 flex-col overflow-hidden rounded-lg border-2 border-wall-line bg-card md:h-[440px]">
          <figcaption className="flex h-9 shrink-0 items-center gap-2 border-b-2 border-wall-line px-3 text-[13px] text-foreground">
            <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: KIND_COLOR[sample.kind as Kind] }} /><span className="font-medium">Người nhận thấy</span>
          </figcaption>
          {failed ? <p role="alert" className="p-4 text-sm text-muted-foreground">Chưa dựng được ví dụ này. Bấm một loại file khác.</p>
            : html === null ? <div className="space-y-3 p-5" aria-busy="true" aria-label="Đang dựng ví dụ"><Skeleton className="h-6 w-1/2" /><Skeleton className="h-4 w-5/6" /><Skeleton className="h-4 w-2/3" /></div>
            // Same sandbox as the preview of an uploaded page: no access to this app.
            : <iframe key={at} title={`Ví dụ ${sample.label}`} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={previewDoc(html)} className="min-h-0 w-full flex-1 border-0 bg-white" />}
        </figure>
        <figure className="absolute bottom-0 left-0 hidden w-72 overflow-hidden rounded-lg border-2 border-wall-line bg-card text-foreground md:block">
          <figcaption className="px-3 py-1.5 text-[13px] font-semibold text-white" style={{ background: KIND_COLOR[sample.kind as Kind] }}>{sample.file}</figcaption>
          <pre className="overflow-hidden p-3 font-mono text-[11px] leading-[1.55]">{sample.text.split("\n").slice(0, 6).join("\n")}</pre>
        </figure>
      </div>
    </div>
  );
}
