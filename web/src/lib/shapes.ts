// The pictures the light field forms: each kind of file as its source, and as the page a recipient gets.
// Drawn on a small canvas; every lit pixel becomes a place for one particle.
import { SAMPLES } from "@/lib/samples";

export const W = 600, H = 420;
export type ShapeKind = "html" | "md" | "react" | "table" | "json" | "image" | "code";
export type Shape = `${ShapeKind}:${"raw" | "page"}`;
export const LIGHT: Record<ShapeKind, string> = { html: "#ff7a4d", md: "#7a9dff", react: "#3fd4ea", table: "#4fe08c", json: "#ffbe45", image: "#ff7ab4", code: "#c9d4e6" };

const RAW: Partial<Record<ShapeKind, string>> = {
  json: `{\n  "don_hang": "DH-0142",\n  "khach": "Lan",\n  "mon": [\n    { "ten": "Phở bò", "sl": 2 },\n    { "ten": "Trà đá", "sl": 2 }\n  ],\n  "tong": 130000,\n  "da_tra": true\n}`,
  code: `def chia_tien(tong, nguoi):\n    moi = tong / nguoi\n    return round(moi, -3)\n\nfor n in range(2, 7):\n    print(n, chia_tien(520000, n))`,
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
// A surface seen as loose points, so what is written on it still reads.
const mist = (g: Pen, color: string, inside: (x: number, y: number) => number) => {
  g.fillStyle = color;
  for (let y = 2; y < H; y += 3) for (let x = 2 + (y % 2); x < W; x += 3) { const a = inside(x, y); if (a > 0) { g.globalAlpha = a; g.fillRect(x, y, 1, 1); } }
  g.globalAlpha = 1;
};

const PAGE: Record<ShapeKind, (g: Pen, c: string) => void> = {
  table(g, c) {
    const rows = SAMPLES[0].text.trim().split("\n").map((r) => r.split(","));
    type(g, "chi-phi-da-lat.csv", 32, 52, 24, WHITE, 600); box(g, 400, 28, 168, 34);
    type(g, "Lọc dòng", 414, 51, 15, SOFT);
    rows.forEach((r, i) => {
      const y = 98 + i * 36; line(g, 24, y + 13, 552, i ? "#4a505c" : c);
      type(g, r[0], 32, y, 17, i ? WHITE : c, i ? 400 : 600); type(g, r[1], 280, y, 17, i ? WHITE : c, i ? 400 : 600);
      type(g, i ? Number(r[2]).toLocaleString("vi") : r[2], 568, y, 17, i ? c : c, i ? 500 : 600, "right");
    });
  },
  react(g, c) {
    type(g, "Chia tiền ăn", 60, 84, 40, WHITE, 600);
    type(g, "Tổng hoá đơn", 60, 130, 18, SOFT); box(g, 60, 144, 480, 50, WHITE); type(g, "520.000", 78, 177, 24, WHITE);
    type(g, "4 người", 60, 236, 18, SOFT);
    g.fillStyle = "#4a505c"; g.fillRect(60, 256, 480, 4); g.fillStyle = c; g.fillRect(60, 256, 150, 4); g.beginPath(); g.arc(210, 258, 13, 0, 7); g.fill();
    type(g, "130.000 đ", 58, 358, 78, c, 600); type(g, "mỗi người", 60, 392, 18, SOFT);
  },
  md(g, c) {
    type(g, "Biên bản họp nhóm", 40, 72, 40, WHITE, 600); type(g, "Chốt lịch ra mắt và chia việc tuần này.", 40, 112, 18, SOFT, 400);
    type(g, "Đã quyết", 40, 166, 25, c, 600);
    ["Ra mắt thứ Năm, không dời nữa", "Bỏ phần đăng ký qua email"].forEach((s, i) => { g.fillStyle = c; g.beginPath(); g.arc(50, 194 + i * 32, 4, 0, 7); g.fill(); type(g, s, 68, 200 + i * 32, 18, WHITE, 400); });
    type(g, "Việc tuần này", 40, 284, 25, c, 600);
    ["Mua tên miền", "Viết trang hướng dẫn", "Gửi link cho khách xem trước"].forEach((s, i) => { box(g, 42, 302 + i * 34, 18, 18, i ? SOFT : c, 4); if (!i) { g.fillStyle = c; g.fillRect(46, 306, 10, 10); } type(g, s, 74, 318 + i * 34, 18, WHITE, 400); });
  },
  html(g, c) {
    mist(g, c, () => 0.75);
    g.clearRect(44, 66, 450, 172); g.clearRect(44, 254, 470, 34);
    g.fillStyle = WHITE; g.textAlign = "left"; g.font = '700 76px Georgia, serif'; g.fillText("Nhà mới,", 52, 134); g.fillText("mời cơm", 52, 216);
    type(g, "Trưa chủ nhật, 11 giờ. Có bún chả.", 52, 278, 21, WHITE, 400);
    g.fillStyle = c; g.beginPath(); g.roundRect(52, 316, 170, 52, 4); g.fill(); g.globalCompositeOperation = "destination-out"; type(g, "Tôi sẽ đến", 137, 349, 20, "#000", 600, "center"); g.globalCompositeOperation = "source-over";
  },
  json(g, c) {
    type(g, "▾ {5 trường}", 40, 58, 20, SOFT);
    const rows: [number, string, string][] = [[1, "don_hang", '"DH-0142"'], [1, "khach", '"Lan"'], [1, "▾ mon", "[2 mục]"], [2, "0", '"Phở bò" × 2'], [2, "1", '"Trà đá" × 2'], [1, "tong", "130000"], [1, "da_tra", "true"]];
    rows.forEach(([d, k, v], i) => { const y = 104 + i * 43, x = 40 + d * 34; g.fillStyle = "#4a505c"; g.fillRect(x - 16, y - 28, 1, 43); g.fillRect(x - 16, y - 7, 11, 1); type(g, k, x, y, 22, WHITE, 400); type(g, v, 270, y, 22, v.startsWith("[") ? SOFT : c, 500); });
  },
  image(g, c) {
    // Sunrise over terraces: made of points already, so it needs no photo.
    const hill = (x: number, k: number) => 236 + k * 34 + Math.sin(x / (70 - k * 6) + k * 2.1) * (24 - k * 3) + Math.sin(x / 31 + k) * 6;
    mist(g, c, (x, y) => { const d = Math.hypot(x - 390, y - 176); return y > hill(x, 0) ? 0 : d < 74 ? 0 : Math.max(0, 0.75 - d / 420); });
    g.fillStyle = "#ffe3c2"; for (let y = 102; y < 250; y += 2) for (let x = 316; x < 464; x += 2) if (Math.hypot(x - 390, y - 176) < 72 && y < hill(x, 0)) g.fillRect(x, y, 1, 1);
    for (let k = 0; k < 5; k++) for (let x = 0; x < W; x++) { const y = hill(x, k), low = hill(x, k + 1); g.fillStyle = k % 2 ? WHITE : c; g.fillRect(x, y, 1, 2); g.globalAlpha = 0.55 - k * 0.07; for (let v = y + 5 + (x % 3) * 2; v < low; v += 7) if (x % 2) g.fillRect(x, v, 1, 1); g.globalAlpha = 1; }
  },
  code(g, c) {
    const lines = rawOf("code").split("\n");
    g.fillStyle = "#4a505c"; g.fillRect(74, 24, 1, 372);
    lines.forEach((l, i) => { const y = 72 + i * 48; type(g, String(i + 1), 56, y, 20, SOFT, 400, "right"); g.textAlign = "left"; g.font = '400 20px "JetBrains Mono", monospace'; g.fillStyle = /def|for|return/.test(l) ? c : WHITE; g.fillText(l, 94, y); });
  },
};

function raw(g: Pen, kind: ShapeKind) {
  const all = rawOf(kind).split("\n").slice(0, 21), step = Math.min(38, 392 / all.length), wide = Math.max(...all.map((l) => l.length));
  g.font = `400 ${Math.max(14, Math.min(step * 0.7, 940 / Math.min(wide, 62), 24))}px "JetBrains Mono", monospace`; g.textAlign = "left";
  all.forEach((l, i) => { g.fillStyle = i % 4 === 0 ? WHITE : "#a9b2c2"; g.fillText(l, 14, 28 + i * step); });
}

export type Points = { pos: Float32Array; rgb: Float32Array };
// `n` places, ordered left to right so the change sweeps across; spare particles drift around the sheet as dust.
export function pointsOf(shape: Shape, n: number): Points {
  const [kind, side] = shape.split(":") as [ShapeKind, "raw" | "page"];
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  if (side === "raw") raw(g, kind); else { box(g, 1, 1, W - 2, H - 2, LIGHT[kind], 14); PAGE[kind](g, LIGHT[kind]); }
  const px = g.getImageData(0, 0, W, H).data, lit: number[] = [];
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (px[(y * W + x) * 4 + 3] > 70) lit.push(y * W + x);
  const pos = new Float32Array(n * 3), rgb = new Float32Array(n * 3), used = Math.min(n, lit.length);
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // Slots are interleaved, so any first part of the particles is an even sample of the whole picture.
  for (let i = 0; i < n; i++) {
    const rank = (i * STRIDE) % n, j = i * 3;
    const slot = Math.floor(rank * used / n), spare = Math.floor((rank + 1) * used / n) === slot;
    if (spare) {
      const x = rank / n * 2 - 1, a = rnd() * 6.283, r = 0.2 + rnd() * 1.6;
      pos[j] = x * 2.1; pos[j + 1] = Math.sin(a) * r; pos[j + 2] = Math.cos(a) * r * 0.9;
      const v = 0.05 + rnd() * 0.16; rgb[j] = v; rgb[j + 1] = v * 1.05; rgb[j + 2] = v * 1.2;
      continue;
    }
    const p = lit[Math.floor((slot + (lit.length > n ? rnd() : 0)) * lit.length / used)], q = p * 4, al = px[q + 3] / 255;
    pos[j] = ((p % W) / W - 0.5) * 2 * (W / H); pos[j + 1] = 1 - Math.floor(p / W) / H * 2; pos[j + 2] = 0;
    rgb[j] = px[q] / 255 * al; rgb[j + 1] = px[q + 1] / 255 * al; rgb[j + 2] = px[q + 2] / 255 * al;
  }
  return { pos, rgb };
}
const STRIDE = 28657; // coprime with the particle counts in use
