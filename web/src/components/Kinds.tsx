import { useEffect, useRef, useState } from "react";
import { SheetScene } from "@/components/SheetScene";
import { useWide } from "@/components/Stage";
import { LIGHT, type ShapeKind } from "@/lib/shapes";
import { cn } from "@/lib/utils";
import { tr } from "@/lib/i18n";

const FILES: { kind: ShapeKind; ext: string; more: string; gets: string }[] = [
  { kind: "html", ext: ".html", more: tr("cả thư mục, .zip", "whole folders, .zip"), gets: tr("Đúng trang bạn làm. Ảnh, CSS, JS và font đi kèm được gộp vào; nhiều trang liên kết nhau vẫn bấm qua lại được.", "Your page, exactly as you made it. Its images, CSS, JS and fonts are packed in, and pages that link to each other still do.") },
  { kind: "md", ext: ".md", more: ".markdown, .txt", gets: tr("Bài viết dàn sẵn: tiêu đề, bảng, danh sách việc, sơ đồ Mermaid.", "A finished article: headings, tables, task lists, Mermaid diagrams.") },
  { kind: "react", ext: ".jsx", more: ".tsx", gets: tr("Ứng dụng chạy thật, bấm và nhập được. Bạn không phải cài hay build gì.", "The app, running. People can click and type, and you have nothing to install or build.") },
  { kind: "table", ext: ".csv", more: ".tsv", gets: tr("Bảng lọc được, bấm tên cột để sắp xếp. Gõ không dấu vẫn tìm ra dòng có dấu.", "A table people can filter, and sort by clicking a column name. Searches ignore accents.") },
  { kind: "json", ext: ".json", more: ".jsonl, .geojson", gets: tr("Cây dữ liệu mở ra, gập lại từng nhánh.", "A tree of the data that opens and folds branch by branch.") },
  { kind: "image", ext: ".png", more: ".jpg, .webp, .svg, .gif", gets: tr("Ảnh vừa khung màn hình, bấm để phóng to. Thả nhiều ảnh thì thành một trang ảnh.", "The picture fitted to the screen, click to zoom. Drop several and they become one gallery page.") },
  { kind: "code", ext: ".py", more: tr(".ts, .sql, .go, .yml và nhiều loại khác", ".ts, .sql, .go, .yml and many more"), gets: tr("Mã nguồn có số dòng, chọn và chép được.", "Source code with line numbers, ready to select and copy.") },
];


// Seven kinds of file down the page; the sheet beside them holds still on screen and becomes each one in turn.
export default function Kinds() {
  const wide = useWide(), list = useRef<HTMLUListElement>(null), [at, setAt] = useState(0);
  useEffect(() => {
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setAt([...list.current!.children].indexOf(e.target)); }, { rootMargin: wide ? "-50% 0px -50% 0px" : "-68% 0px -32% 0px" });
    for (const li of list.current!.children) io.observe(li);
    return () => io.disconnect();
  }, [wide]);
  return (
    <section id="loai-file" className="relative scroll-mt-14">
      <h2 className="rise mx-auto max-w-[1320px] px-5 pt-24 font-display text-[clamp(1.6rem,3.5vw,3rem)] leading-[1.25] font-light tracking-[-.045em] text-balance md:px-10 md:pt-36">{tr("Mỗi loại file hiện ra ", "Every kind of file ")}<br className="hidden md:inline" />{tr("theo cách của nó", "shows up its own way")}</h2>
      <div className="mx-auto grid max-w-[1320px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="sticky top-14 z-10 h-[44svh] bg-background lg:order-2 lg:h-[calc(100svh-56px)]"><SheetScene shape={`${FILES[at].kind}:page`} fit={0.84} /></div>
        <ul ref={list} className="lg:py-[22svh]">
          {FILES.map((f, i) => (
            <li key={f.ext} className={cn("flex min-h-[46svh] flex-col justify-center px-5 transition-opacity duration-500 md:px-10 lg:min-h-[56svh]", i !== at && "opacity-35")}>
              <h3 className="font-display text-[clamp(3rem,6.5vw,6rem)] leading-none font-light tracking-[-.07em]" style={{ color: LIGHT[f.kind] }}>{f.ext}</h3>
              <p className="mt-6 max-w-md text-lg leading-relaxed">{f.gets}</p>
              <p className="mt-3 font-mono text-[13px] text-muted-foreground">{f.more}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
