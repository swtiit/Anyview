// The two sides of the sheet in the opening scene: each kind of file as its source, and as the page a recipient gets.
import { LOCALE, tr } from "@/lib/i18n";
import { SAMPLES } from "@/lib/samples";

export const W = 600, H = 420;
export type ShapeKind = "html" | "md" | "react" | "table" | "json" | "image" | "code";
export type Shape = `${ShapeKind}:${"raw" | "page"}`;
export const LIGHT: Record<ShapeKind, string> = { html: "#ff7a4d", md: "#7a9dff", react: "#3fd4ea", table: "#4fe08c", json: "#ffbe45", image: "#ff7ab4", code: "#c9d4e6" };

const RAW: Partial<Record<ShapeKind, string>> = {
  json: tr(`{\n  "don_hang": "DH-0142",\n  "khach": "Lan",\n  "mon": [\n    { "ten": "Phở bò", "sl": 2 },\n    { "ten": "Trà đá", "sl": 2 }\n  ],\n  "tong": 130000,\n  "da_tra": true\n}`,
    `{\n  "order": "A-0142",\n  "customer": "Lan",\n  "items": [\n    { "name": "Beef pho", "qty": 2 },\n    { "name": "Iced tea", "qty": 2 }\n  ],\n  "total": 13.5,\n  "paid": true\n}`),
  code: tr(`def chia_tien(tong, nguoi):\n    moi = tong / nguoi\n    return round(moi, -3)\n\nfor n in range(2, 7):\n    print(n, chia_tien(520000, n))`,
    `def split_bill(total, people):\n    each = total / people\n    return round(each, 2)\n\nfor n in range(2, 7):\n    print(n, split_bill(52, n))`),
  image: Array.from({ length: 17 }, (_, r) => Array.from({ length: 22 }, (_, c) => ((r * 73 + c * 151 + r * c * 37) % 256).toString(16).padStart(2, "0")).join(" ")).join("\n"),
};
const rawOf = (k: ShapeKind) => RAW[k] ?? SAMPLES.find((s) => s.kind === k)!.text;

type Pen = CanvasRenderingContext2D;
const WHITE = "#e9edf5", SOFT = "#7d8594";
const type = (g: Pen, s: string, x: number, y: number, px: number, color = WHITE, weight = 500, align: CanvasTextAlign = "left") => {
  g.font = `${weight} ${px}px "Be Vietnam Pro", sans-serif`; g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y);
};
const line = (g: Pen, x: number, y: number, w: number, color = SOFT) => { g.fillStyle = color; g.fillRect(x, y, w, 1); };
const box = (g: Pen, x: number, y: number, w: number, h: number, color = SOFT, r = 8) => { g.strokeStyle = color; g.lineWidth = 1.2; g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); };
const GROUND: Partial<Record<ShapeKind, string>> = { html: "#26110a", image: "#1c1020" };

const PAGE: Record<ShapeKind, (g: Pen, c: string) => void> = {
  table(g, c) {
    const rows = SAMPLES[0].text.trim().split("\n").map((r) => r.split(","));
    type(g, SAMPLES[0].file, 32, 52, 24, WHITE, 600); box(g, 400, 28, 168, 34);
    type(g, tr("Lọc dòng", "Filter rows"), 414, 51, 15, SOFT);
    rows.forEach((r, i) => {
      const y = 98 + i * 36; line(g, 24, y + 13, 552, i ? "#4a505c" : c);
      type(g, r[0], 32, y, 17, i ? WHITE : c, i ? 400 : 600); type(g, r[1], 280, y, 17, i ? WHITE : c, i ? 400 : 600);
      type(g, i ? Number(r[2]).toLocaleString(LOCALE) : r[2], 568, y, 17, i ? c : c, i ? 500 : 600, "right");
    });
  },
  react(g, c) {
    type(g, tr("Chia tiền ăn", "Split the bill"), 60, 84, 40, WHITE, 600);
    type(g, tr("Tổng hoá đơn", "Total"), 60, 130, 18, SOFT); box(g, 60, 144, 480, 50, WHITE); type(g, tr("520.000", "52"), 78, 177, 24, WHITE);
    type(g, tr("4 người", "4 people"), 60, 236, 18, SOFT);
    g.fillStyle = "#4a505c"; g.fillRect(60, 256, 480, 4); g.fillStyle = c; g.fillRect(60, 256, 150, 4); g.beginPath(); g.arc(210, 258, 13, 0, 7); g.fill();
    type(g, tr("130.000 đ", "$13.00"), 58, 358, 78, c, 600); type(g, tr("mỗi người", "each"), 60, 392, 18, SOFT);
  },
  md(g, c) {
    type(g, tr("Biên bản họp nhóm", "Team meeting"), 40, 72, 40, WHITE, 600); type(g, tr("Chốt lịch ra mắt và chia việc tuần này.", "Launch date settled, this week's work shared out."), 40, 112, 18, SOFT, 400);
    type(g, tr("Đã quyết", "Decided"), 40, 166, 25, c, 600);
    [tr("Ra mắt thứ Năm, không dời nữa", "Launch on Thursday, no more delays"), tr("Bỏ phần đăng ký qua email", "Drop the email sign-up")].forEach((s, i) => { g.fillStyle = c; g.beginPath(); g.arc(50, 194 + i * 32, 4, 0, 7); g.fill(); type(g, s, 68, 200 + i * 32, 18, WHITE, 400); });
    type(g, tr("Việc tuần này", "This week"), 40, 284, 25, c, 600);
    [tr("Mua tên miền", "Buy the domain"), tr("Viết trang hướng dẫn", "Write the help page"), tr("Gửi link cho khách xem trước", "Send the client a preview link")].forEach((s, i) => { box(g, 42, 302 + i * 34, 18, 18, i ? SOFT : c, 4); if (!i) { g.fillStyle = c; g.fillRect(46, 306, 10, 10); } type(g, s, 74, 318 + i * 34, 18, WHITE, 400); });
  },
  html(g, c) {
    g.fillStyle = c; g.textAlign = "left"; g.font = '700 84px Georgia, serif'; g.fillText(tr("Nhà mới,", "New home,"), 48, 128); g.fillText(tr("mời cơm", "come eat"), 48, 218);
    type(g, tr("Trưa chủ nhật, 11 giờ. Có bún chả.", "Sunday lunch, 11 am. There will be bun cha."), 50, 278, 21, "#ffe9dc", 400);
    g.fillStyle = c; g.beginPath(); g.roundRect(50, 316, 170, 52, 4); g.fill(); type(g, tr("Tôi sẽ đến", "I'll be there"), 135, 349, 20, "#26110a", 600, "center");
  },
  json(g, c) {
    type(g, tr("▾ {5 trường}", "▾ {5 fields}"), 40, 58, 20, SOFT);
    const rows: [number, string, string][] = tr([[1, "don_hang", '"DH-0142"'], [1, "khach", '"Lan"'], [1, "▾ mon", "[2 mục]"], [2, "0", '"Phở bò" × 2'], [2, "1", '"Trà đá" × 2'], [1, "tong", "130000"], [1, "da_tra", "true"]],
      [[1, "order", '"A-0142"'], [1, "customer", '"Lan"'], [1, "▾ items", "[2 items]"], [2, "0", '"Beef pho" × 2'], [2, "1", '"Iced tea" × 2'], [1, "total", "13.5"], [1, "paid", "true"]]);
    rows.forEach(([d, k, v], i) => { const y = 104 + i * 43, x = 40 + d * 34; g.fillStyle = "#4a505c"; g.fillRect(x - 16, y - 28, 1, 43); g.fillRect(x - 16, y - 7, 11, 1); type(g, k, x, y, 22, WHITE, 400); type(g, v, 270, y, 22, v.startsWith("[") ? SOFT : c, 500); });
  },
  image(g) {
    // Sunrise over rice terraces, each step of the hill a flat shape.
    g.fillStyle = "#ffd9a8"; g.beginPath(); g.arc(390, 170, 66, 0, 7); g.fill();
    ["#ff7ab4", "#d95f9c", "#a94a86", "#77376b", "#4a254b", "#2b1731"].forEach((tint, k) => {
      const hill = (x: number) => 216 + k * 36 + Math.sin(x / (92 - k * 6) + k * 2.1) * (26 - k * 3) + Math.sin(x / 41 + k) * 5;
      g.fillStyle = tint; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 4) g.lineTo(x, hill(x)); g.lineTo(W, H); g.fill();
    });
  },
  code(g, c) {
    const lines = rawOf("code").split("\n");
    g.fillStyle = "#4a505c"; g.fillRect(74, 24, 1, 372);
    lines.forEach((l, i) => { const y = 72 + i * 48; type(g, String(i + 1), 56, y, 20, SOFT, 400, "right"); g.textAlign = "left"; g.font = '400 20px "JetBrains Mono", monospace'; g.fillStyle = /def|for|return/.test(l) ? c : WHITE; g.fillText(l, 94, y); });
  },
};

function raw(g: Pen, kind: ShapeKind) {
  const all = rawOf(kind).split("\n").slice(0, 21), step = Math.min(36, 384 / all.length), wide = Math.max(...all.map((l) => l.length));
  g.font = `400 ${Math.max(14, Math.min(step * 0.7, 910 / Math.min(wide, 62), 24))}px "JetBrains Mono", monospace`; g.textAlign = "left";
  all.forEach((l, i) => { g.fillStyle = i % 4 === 0 ? WHITE : "#a9b2c2"; g.fillText(l, 24, 38 + i * step); });
}

// The picture for one side of the sheet, drawn `scale` times larger than its 600 by 420 so it stays sharp.
export function draw(shape: Shape, scale: number): HTMLCanvasElement {
  const [kind, side] = shape.split(":") as [ShapeKind, "raw" | "page"], page = side === "page";
  const cv = document.createElement("canvas"); cv.width = W * scale; cv.height = H * scale;
  const g = cv.getContext("2d")!;
  g.scale(scale, scale);
  g.save(); g.beginPath(); g.roundRect(1, 1, W - 2, H - 2, 12); g.clip();
  g.fillStyle = page ? GROUND[kind] ?? "#101113" : "#0d0d0f"; g.fillRect(0, 0, W, H);
  if (page) PAGE[kind](g, LIGHT[kind]); else raw(g, kind);
  g.restore();
  box(g, 1.5, 1.5, W - 3, H - 3, page ? LIGHT[kind] : "#3a3e47", 12);
  return cv;
}
