import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { build, pasted } from "@/lib/bundle";
import { KIND_COLOR } from "@/components/kind";
import type { Kind } from "@/lib/convert";
import { Refusal } from "@/lib/convert";
import { num, size } from "@/lib/format";
import { previewDoc } from "@/lib/preview";
import { SAMPLES } from "@/lib/samples";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

// Just enough colouring to read the samples by. k: structure, s: text values, n: numbers, d: punctuation that can recede.
const RULES: Record<string, RegExp> = {
  table: /(?<k>(?<![\s\S])[^\n]+)|(?<d>,)|(?<n>(?<=,)\d[\d.]*(?=,|$))/gm,
  html: /(?<d><!--[\s\S]*?-->|<!doctype[^>]*>)|(?<k><\/?[a-z][\w-]*|(?<=[\w"'])>|(?<=<\/?[a-z]\w*)>)|(?<s>"[^"\n]*")|(?<n>#[\da-f]{6}\b|\b[\d.]+(?:rem|px|vh|fr)\b)/gi,
  md: /(?<k>^#{1,6} .*$)|(?<n>\*\*[^*\n]+\*\*)|(?<d>^\s*- (?:\[[ x]\])?|\||---)/gm,
  react: /(?<s>"[^"\n]*")|(?<k>\b(?:import|from|export|default|function|const|return)\b|<\/?[a-z]\w*)|(?<n>\b\d+\b)/g,
};
const TINT = { s: "var(--kind-table)", n: "var(--kind-json)", d: "var(--muted-foreground)" } as const;
function Colored({ kind, text }: { kind: Kind; text: string }) {
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(RULES[kind])) {
    const g = Object.entries(m.groups!).find(([, v]) => v !== undefined)?.[0] as "k" | keyof typeof TINT | undefined;
    if (!g || !m[0]) continue;
    out.push(text.slice(at, m.index), <span key={m.index} style={{ color: g === "k" ? KIND_COLOR[kind] : TINT[g] }}>{m[0]}</span>);
    at = m.index + m[0].length;
  }
  return <>{out}{text.slice(at)}</>;
}

type Result = { html: string; ms: number; bytes: number };
const CODE = "p-4 font-mono text-[13px] leading-[1.65] whitespace-pre [tab-size:2]";

// The front page's proof: type on the left, and the right is what a recipient would get, made by the same code as an upload.
// Nothing typed here leaves the browser.
export default function Playground() {
  const [at, setAt] = useState(0);
  const [texts, setTexts] = useState<string[]>(() => SAMPLES.map((s) => s.text));
  const [results, setResults] = useState<Record<number, Result>>({});
  const [error, setError] = useState("");
  const paint = useRef<HTMLPreElement>(null);
  const built = useRef<Record<number, string>>({});
  const sample = SAMPLES[at], kind = sample.kind as Kind, text = texts[at], result = results[at];

  useEffect(() => {
    setError("");
    if (built.current[at] === text) return;
    let on = true;
    const t = setTimeout(async () => {
      const from = performance.now();
      try {
        const b = await build(pasted(kind, text, sample.file));
        if (!on) return;
        built.current[at] = text;
        setResults((r) => ({ ...r, [at]: { html: b.html, ms: performance.now() - from, bytes: b.bytes } }));
      } catch (e) {
        if (on) setError(e instanceof Refusal ? e.message : tr("Chưa dựng được nội dung này. Sửa lại hoặc về bản mẫu.", "Couldn't build this. Edit it again or go back to the sample."));
      }
    }, built.current[at] === undefined ? 0 : 400);
    return () => { on = false; clearTimeout(t); };
  }, [at, text, kind, sample.file]);

  const write = (v: string) => setTexts((all) => all.map((x, i) => (i === at ? v : x)));
  const follow = (e: React.UIEvent<HTMLTextAreaElement>) => { if (paint.current) paint.current.style.transform = `translate(${-e.currentTarget.scrollLeft}px,${-e.currentTarget.scrollTop}px)`; };
  return (
    <div className="grid bg-card lg:grid-cols-2">
      <div className="flex min-w-0 flex-col border-b lg:border-r lg:border-b-0">
        <div className="flex h-11 shrink-0 border-b">
          <div role="group" aria-label={tr("Chọn file mẫu", "Choose a sample file")} className="flex min-w-0 flex-1 overflow-x-auto">
            {SAMPLES.map((s, i) => (
              <button key={s.file} type="button" aria-pressed={i === at} onClick={() => setAt(i)} style={i === at ? { boxShadow: `inset 0 2px ${KIND_COLOR[s.kind as Kind]}` } : undefined}
                className={cn("shrink-0 border-r px-3.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", i === at ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground")}>{s.label}</button>
            ))}
          </div>
          {text !== sample.text && <button type="button" onClick={() => write(sample.text)} className="flex shrink-0 items-center gap-1.5 px-3 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"><RotateCcw className="size-3.5" />{tr("Về bản mẫu", "Reset sample")}</button>}
        </div>
        <div key={at} className="relative h-64 overflow-hidden bg-background lg:h-[420px]">
          <pre ref={paint} aria-hidden="true" className={cn("pointer-events-none absolute top-0 left-0 m-0", CODE)}><Colored kind={kind} text={text} />{"\n"}</pre>
          <textarea value={text} onChange={(e) => write(e.target.value)} onScroll={follow} wrap="off" spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label={tr(`Nội dung ${sample.file}, sửa được`, `Contents of ${sample.file}, editable`)}
            className={cn("absolute inset-0 size-full resize-none overflow-auto bg-transparent text-transparent caret-foreground outline-none selection:bg-foreground/25 selection:text-transparent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", CODE)} />
        </div>
        <p className="flex h-9 shrink-0 items-center border-t px-4 text-[13px] text-muted-foreground"><span className="truncate"><span className="font-mono text-xs text-foreground">{sample.file}</span>{tr(" · sửa thử, kết quả đổi theo", " · edit it and the result follows")}</span></p>
      </div>
      <div className="flex min-w-0 flex-col">
        <p className="flex h-11 shrink-0 items-center border-b px-4 text-sm font-medium">{tr("Người nhận thấy", "What the recipient sees")}</p>
        <div className="h-80 lg:h-[420px]">
          {/* Same sandbox as the preview of an uploaded page: no access to this app. */}
          {result ? <iframe key={at} title={tr(`Kết quả từ ${sample.file}`, `Result of ${sample.file}`)} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={previewDoc(result.html)} className="block size-full border-0 bg-card" />
            : !error && <div className="space-y-3 p-5" aria-busy="true" aria-label={tr("Đang dựng trang", "Building the page")}><Skeleton className="h-6 w-1/2" /><Skeleton className="h-4 w-5/6" /><Skeleton className="h-4 w-2/3" /></div>}
        </div>
        <p role="status" className="flex h-9 shrink-0 items-center border-t px-4 text-[13px] text-muted-foreground tabular">
          {error ? <span className="truncate text-warn">{error}</span> : result ? <span className="truncate">{tr("Dựng xong sau ", "Built in ")}{num(Math.max(1, Math.round(result.ms)))}{tr(" ms, trang nặng ", " ms, page size ")}{size(result.bytes)}</span> : tr("Đang dựng trang", "Building the page")}
        </p>
      </div>
    </div>
  );
}
