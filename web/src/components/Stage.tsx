import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { SheetScene } from "@/components/SheetScene";
import { LIGHT, type Shape, type ShapeKind } from "@/lib/shapes";
import { tr } from "@/lib/i18n";

const REEL: [ShapeKind, string][] = [["react", tr("chia-tien.jsx", "split-bill.jsx")], ["image", tr("ruong-bac-thang.webp", "rice-terraces.webp")], ["table", tr("chi-phi-da-lat.csv", "trip-costs.csv")], ["html", tr("thiep-tan-gia.html", "housewarming.html")], ["md", tr("bien-ban-hop.md", "team-meeting.md")], ["json", tr("don-hang.json", "order.json")]];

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
        <span aria-hidden="true" className="flex items-center gap-2.5"><span className="size-2 rounded-full transition-colors duration-700" style={{ background: page ? LIGHT[kind] : "var(--muted-foreground)" }} />{file}<span className="hidden text-muted-foreground sm:inline">{page ? tr("người nhận thấy", "what they see") : tr("file bạn thả vào", "the file you drop")}</span></span>
        <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? tr("Chạy tiếp hoạt cảnh", "Resume animation") : tr("Dừng hoạt cảnh", "Pause animation")} className="grid size-9 place-items-center rounded-full border text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring">{paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}</button>
      </div>
    </>
  );
}
