import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { SheetScene } from "@/components/SheetScene";
import { LIGHT, type Shape, type ShapeKind } from "@/lib/shapes";

const REEL: [ShapeKind, string][] = [["react", "chia-tien.jsx"], ["image", "ruong-bac-thang.webp"], ["table", "chi-phi-da-lat.csv"], ["html", "thiep-tan-gia.html"], ["md", "bien-ban-hop.md"], ["json", "don-hang.json"]];

export function useWide() {
  const [wide, set] = useState(() => matchMedia("(min-width: 1024px)").matches);
  useEffect(() => { const m = matchMedia("(min-width: 1024px)"), on = () => set(m.matches); m.addEventListener("change", on); return () => m.removeEventListener("change", on); }, []);
  return wide;
}

// The opening scene, behind the headline: a file's source turns into the page its recipient sees, one kind after another.
export default function Stage() {
  const wide = useWide();
  const [at, setAt] = useState(0); // even: source, odd: page
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setAt((n) => (n + 1) % (REEL.length * 2)), at % 2 ? 5200 : 2700);
    return () => clearTimeout(t);
  }, [at, paused]);
  const [kind, file] = REEL[at >> 1], page = at % 2 === 1, shape: Shape = `${kind}:${page ? "page" : "raw"}`;
  return (
    <>
      <div className="absolute inset-x-0 bottom-0 h-[max(22rem,46svh)] lg:h-full"><SheetScene shape={shape} paused={paused} x={wide ? 0.72 : 0.5} y={wide ? 0.48 : 0.43} fit={wide ? 0.46 : 0.86} tall={0.7} /></div>
      <div className="absolute right-5 bottom-5 flex items-center gap-3 font-mono text-[13px] md:right-10 md:bottom-8">
        <span aria-hidden="true" className="flex items-center gap-2.5"><span className="size-2 rounded-full transition-colors duration-700" style={{ background: page ? LIGHT[kind] : "var(--muted-foreground)" }} />{file}<span className="hidden text-muted-foreground sm:inline">{page ? "người nhận thấy" : "file bạn thả vào"}</span></span>
        <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? "Chạy tiếp hoạt cảnh" : "Dừng hoạt cảnh"} className="grid size-9 place-items-center rounded-full border text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring">{paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}</button>
      </div>
    </>
  );
}
