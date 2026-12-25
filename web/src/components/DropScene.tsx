import { useEffect, useState } from "react";
import { SheetScene } from "@/components/SheetScene";
import { useWide } from "@/components/Stage";
import type { Shape } from "@/lib/shapes";
import { tr } from "@/lib/i18n";

const REEL: Shape[] = ["html:raw", "html:page", "table:raw", "table:page", "md:raw", "md:page"];

// Files are over the window: the whole screen becomes the place to let go. Never takes the pointer, so the drop lands beneath.
export default function DropScene() {
  const wide = useWide(), [at, setAt] = useState(0);
  useEffect(() => { const t = setTimeout(() => setAt((n) => (n + 1) % REEL.length), at % 2 ? 2800 : 1500); return () => clearTimeout(t); }, [at]);
  return (
    <div className="pointer-events-none fixed inset-0 z-30 animate-in bg-background duration-200 fade-in">
      <SheetScene shape={REEL[at]} y={0.42} fit={wide ? 0.5 : 0.84} tall={0.62} />
      <p role="status" className="absolute inset-x-0 bottom-[9vh] px-5 text-center font-display text-[clamp(1.6rem,3.6vw,3.2rem)] font-light tracking-[-.05em]">{tr("Thả để tạo trang mới", "Drop to create a new page")}</p>
    </div>
  );
}
