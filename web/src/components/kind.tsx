import { kindOf, type Kind } from "@/lib/convert";
import { cn } from "@/lib/utils";

// One flat colour per kind of file, the same in every list and in both themes. White text on each passes 4.5:1.
export const KIND_COLOR: Record<Kind, string> = {
  html: "var(--kind-html)", md: "var(--kind-md)", react: "var(--kind-react)", table: "var(--kind-table)",
  json: "var(--kind-json)", image: "var(--kind-image)", code: "var(--kind-code)", text: "var(--kind-code)",
};
export function KindTag({ file, className }: { file: string; className?: string }) {
  const kind = kindOf(file) ?? "html";
  return <span style={{ background: KIND_COLOR[kind] }} className={cn("rounded-[3px] px-1 text-[10px] leading-4 font-semibold text-white uppercase", className)}>{(/\.([a-z0-9]{1,5})$/i.exec(file)?.[1] ?? "html").replace(/^htm$/i, "html")}</span>;
}
