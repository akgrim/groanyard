/* Pure helpers for slicing an uploaded texture sheet into tiles. The UI draws the picker. */

export interface CropRect { sx: number; sy: number; sw: number; sh: number }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Full tiles only (left-to-right, top-to-bottom). Leftover edge pixels are ignored. Caps at 200. */
export function gridSlices(imgW: number, imgH: number, tile: number): CropRect[] {
  const t = Math.max(1, tile | 0), w = Math.max(0, imgW | 0), h = Math.max(0, imgH | 0);
  const cols = Math.floor(w / t), rows = Math.floor(h / t);
  if (cols < 1 || rows < 1) return w > 0 && h > 0 ? [{ sx: 0, sy: 0, sw: w, sh: h }] : [];
  const out: CropRect[] = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    out.push({ sx: x * t, sy: y * t, sw: t, sh: t });
    if (out.length >= 200) return out;
  }
  return out;
}

/** A dragged rectangle on the sheet, snapped to whole pixels and clipped to the image. */
export function manualRect(x0: number, y0: number, x1: number, y1: number, imgW: number, imgH: number): CropRect | null {
  const w = Math.max(0, imgW | 0), h = Math.max(0, imgH | 0);
  if (!w || !h) return null;
  const sx = clamp(Math.round(Math.min(x0, x1)), 0, w);
  const sy = clamp(Math.round(Math.min(y0, y1)), 0, h);
  const ex = clamp(Math.round(Math.max(x0, x1)), 0, w);
  const ey = clamp(Math.round(Math.max(y0, y1)), 0, h);
  const sw = ex - sx, sh = ey - sy;
  if (sw < 1 || sh < 1) {
    const px = clamp(sx, 0, w - 1), py = clamp(sy, 0, h - 1);
    return { sx: px, sy: py, sw: 1, sh: 1 };
  }
  return { sx, sy, sw, sh };
}

/** Convert a pointer position on a displayed canvas back to image pixels. */
export function canvasToImage(cx: number, cy: number, canvasW: number, canvasH: number, imgW: number, imgH: number) {
  const x = (cx / Math.max(1, canvasW)) * imgW, y = (cy / Math.max(1, canvasH)) * imgH;
  return { x: clamp(x, 0, imgW), y: clamp(y, 0, imgH) };
}
