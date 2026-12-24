// Pictures, before they are written into a page.

// Phone photos carry where and when they were taken, and a shared link would hand that to every visitor.
// Those blocks go without touching the picture itself; only "which way is up" is written back.
export function withoutExif(b: Uint8Array): Uint8Array {
  if (b[0] !== 0xff || b[1] !== 0xd8) return b;
  const keep = [b.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= b.length && b[at] === 0xff && b[at + 1] !== 0xda) {
    if (b[at + 1] === 0xff) { at++; continue; } // padding
    const kind = b[at + 1], end = at + 2 + ((b[at + 2] << 8) | b[at + 3]), block = b.subarray(at, end);
    if (kind === 0xe1) { // EXIF and XMP
      const turn = orientation(block);
      if (turn > 1) keep.push(Uint8Array.from([0xff, 0xe1, 0, 34, 69, 120, 105, 102, 0, 0, 77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]));
    } else if (kind !== 0xed) keep.push(block); // 0xed: IPTC, which can name the place
    at = end;
  }
  keep.push(b.subarray(at));
  const out = new Uint8Array(keep.reduce((n, k) => n + k.length, 0));
  keep.reduce((n, k) => (out.set(k, n), n + k.length), 0);
  return out;
}
function orientation(block: Uint8Array) {
  try {
    const v = new DataView(block.buffer, block.byteOffset, block.length), tiff = 10, little = v.getUint16(tiff) === 0x4949;
    if (v.getUint32(4) !== 0x45786966) return 1; // "Exif"
    const dir = tiff + v.getUint32(tiff + 4, little);
    for (let i = 0, n = v.getUint16(dir, little); i < n; i++) {
      const field = dir + 2 + i * 12;
      if (v.getUint16(field, little) === 0x112) { const turn = v.getUint16(field + 8, little); return turn <= 8 ? turn : 1; }
    }
  } catch { /* cut short */ }
  return 1;
}

// GIFs would lose their movement and SVGs have no pixels to lose.
export const canShrink = (type: string) => /^image\/(jpeg|png|webp|avif|bmp)$/.test(type);
export async function shrink(file: Blob, side: number, quality: number): Promise<Blob> {
  const pic = await createImageBitmap(file), k = Math.min(1, side / Math.max(pic.width, pic.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(pic.width * k)), height: Math.max(1, Math.round(pic.height * k)) });
  const draw = canvas.getContext("2d")!;
  const save = (type: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, quality));
  draw.drawImage(pic, 0, 0, canvas.width, canvas.height);
  let out = await save("image/webp");
  if (out?.type !== "image/webp") { // Safari can't write WebP; JPEG has no transparency, so what was see-through turns white
    draw.globalCompositeOperation = "destination-over";
    draw.fillStyle = "#fff";
    draw.fillRect(0, 0, canvas.width, canvas.height);
    out = await save("image/jpeg");
  }
  pic.close();
  return out && out.size < file.size ? out : file;
}
