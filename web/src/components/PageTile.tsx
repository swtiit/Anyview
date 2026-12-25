import { useEffect, useRef, useState } from "react";
import { FileCode2 } from "lucide-react";
import { cachedSource } from "@/components/common";
import { KIND_COLOR } from "@/components/kind";
import { Skeleton } from "@/components/ui/skeleton";
import { kindOf, sourceOf } from "@/lib/convert";
import type { Page } from "@/lib/types";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

// Past this size a thumbnail costs more to download and lay out than it is worth.
const THUMB_MAX = 1024 * 1024;
const NEEDS_SCRIPT = new Set(["react", "table", "json", "code"]); // these draw themselves, so with scripts off they are blank

const PROSE = new Set(["md", "text"]); // laid out narrower, so the words can still be read at this size

// Data saved on one long line is broken up the way a person would write it.
const firstLines = (kind: string, text?: string) => {
  if (kind === "json" && text && !text.trim().includes("\n")) try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* shown as it is */ }
  return text?.slice(0, 1400);
};

export const TILES = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-x-6 gap-y-9 md:gap-x-8 md:gap-y-12";

// The real page, scaled down, scripts off; what needs scripts shows its own first lines instead. Loads when scrolled near.
// The sheet leans towards the pointer. `--fit`, set on the grid, is how much of 1280px one tile is wide.
export function Sheet({ page: { id, version, size: bytes, file } }: { page: Page }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [got, setGot] = useState<{ html?: string; text?: string } | null>(null);
  const kind = kindOf(file) ?? "html", scripted = NEEDS_SCRIPT.has(kind), across = PROSE.has(kind) ? 640 : 1280;
  useEffect(() => {
    const el = ref.current;
    setGot(null);
    if (!el || bytes > THUMB_MAX) return;
    const io = new IntersectionObserver(([en]) => {
      if (!en.isIntersecting) return;
      io.disconnect();
      cachedSource(id, version).then((html) => setGot(scripted ? { text: firstLines(kind, sourceOf(html)?.text) } : { html }), () => {});
    }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [id, version, bytes, scripted]);
  const lean = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect(), s = ref.current!.style;
    s.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`);
    s.setProperty("--rx", `${(0.5 - (e.clientY - r.top) / r.height) * 12}deg`);
  };
  const rest = () => { ref.current!.style.removeProperty("--rx"); ref.current!.style.removeProperty("--ry"); };
  return (
    <span className="block [perspective:1100px]" onPointerMove={lean} onPointerLeave={rest}>
      <span ref={ref} data-sheet={id} aria-hidden="true" style={{ "--kind": KIND_COLOR[kind] } as React.CSSProperties}
        className={cn("relative grid aspect-[16/11] w-full place-items-center overflow-hidden rounded-xl border bg-card text-muted-foreground transition-[transform,border-color] duration-200 ease-out [transform:rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))] group-hover:border-(--kind) motion-reduce:[transform:none]")}>
        {got?.html !== undefined
          ? <iframe sandbox="" tabIndex={-1} srcDoc={got.html} title="" className="pointer-events-none absolute top-0 left-0 origin-top-left border-0 bg-white scheme-light-dark" style={{ width: across, height: across * 11 / 16, transform: `scale(calc(var(--fit, .25) * ${1280 / across}))` }} />
          : got?.text ? <span className="absolute inset-0 overflow-hidden p-5 text-left font-mono text-[12px] leading-[1.75] whitespace-pre text-(--kind)">{got.text}</span>
          : <FileCode2 className="size-6" />}
      </span>
    </span>
  );
}

export function TilesSkeleton() {
  return <div className={TILES} aria-busy="true" aria-label={tr("Đang tải", "Loading")}>{Array.from({ length: 6 }, (_, i) => <div key={i}><Skeleton className="aspect-[16/11] w-full rounded-xl" /><Skeleton className="mt-4 h-4 w-3/5" /><Skeleton className="mt-2 h-3 w-2/5" /></div>)}</div>;
}
