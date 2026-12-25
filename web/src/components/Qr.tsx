import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

// Always dark on white with a quiet border, also in dark mode: many phone cameras can't read an inverted code.
export function Qr({ text, className }: { text: string; className?: string }) {
  const [svg, setSvg] = useState<{ n: number; d: string } | null>(null);
  useEffect(() => {
    let live = true;
    import("qrcode-generator").then(({ default: qrcode }) => {
      const qr = qrcode(0, "M");
      qr.addData(text);
      qr.make();
      const n = qr.getModuleCount();
      let d = "";
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
      if (live) setSvg({ n: n + 8, d });
    }).catch(() => {});
    return () => { live = false; };
  }, [text]);
  return (
    <span className={cn("block size-36 shrink-0 overflow-hidden rounded-md border bg-white", className)}>
      {svg && <svg viewBox={`0 0 ${svg.n} ${svg.n}`} role="img" aria-label={tr("Mã QR mở link này", "QR code that opens this link")} shapeRendering="crispEdges" className="size-full"><path d={svg.d} fill="#000" /></svg>}
    </span>
  );
}
