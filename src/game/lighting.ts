/* Dynamic 2D lighting. A darkness layer is drawn into a small canvas each frame, then lights are cut
   out of it: the player's own glow and flashlight cone, muzzle flashes and explosions.
   Every light is clipped to a visibility polygon, so walls and closed doors cast real shadows.
   The canvas is low-res on purpose: it is cheap, and the upscale softens the shadow edges. */
import { visibility } from '../sim';

export interface Light { x: number; y: number; r: number; a0?: number; a1?: number; power: number; rays?: number }
export interface LightView { x: number; y: number; zoom: number; w: number; h: number }

export class Lighting {
  canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; scale = 0.5;
  constructor() { this.canvas = document.createElement('canvas'); this.ctx = this.canvas.getContext('2d')!; }
  resize(w: number, h: number) {
    const cw = Math.max(16, Math.round(w * this.scale)), ch = Math.max(16, Math.round(h * this.scale));
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
  }
  draw(view: LightView, darkness: number, tint: string, lights: Light[], blocks: (cx: number, cy: number) => boolean, cell: number) {
    const c = this.ctx, k = this.scale * view.zoom;
    const sx = (x: number) => (x - view.x) * k, sy = (y: number) => (y - view.y) * k;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.fillStyle = `rgba(${tint},${darkness})`;
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.globalCompositeOperation = 'destination-out';
    for (const L of lights) {
      const cone = L.a0 !== undefined && L.a1 !== undefined;
      const poly = visibility(L.x, L.y, L.r, cell, blocks, L.rays || (cone ? 64 : 120), cone ? L.a0 : -Math.PI, cone ? L.a1 : Math.PI);
      c.save();
      c.beginPath();
      if (cone) c.moveTo(sx(L.x), sy(L.y)); else c.moveTo(sx(poly[0]), sy(poly[1]));
      for (let i = 0; i < poly.length; i += 2) c.lineTo(sx(poly[i]), sy(poly[i + 1]));
      c.closePath(); c.clip();
      const g = c.createRadialGradient(sx(L.x), sy(L.y), 0, sx(L.x), sy(L.y), L.r * k);
      g.addColorStop(0, `rgba(0,0,0,${L.power})`); g.addColorStop(0.55, `rgba(0,0,0,${L.power * 0.75})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(sx(L.x) - L.r * k, sy(L.y) - L.r * k, L.r * k * 2, L.r * k * 2);
      c.restore();
    }
    c.globalCompositeOperation = 'source-over';
  }
}

/** How lit a world point is (0 dark .. 1 fully lit), using the same lights, falloff and wall shadows as the
 *  darkness layer, but cheap enough to run per zombie per frame on a phone: a short grid walk per light. */
export function lightAt(x: number, y: number, lights: Light[], blocks: (cx: number, cy: number) => boolean, cell: number): number {
  let dark = 1;
  for (const L of lights) {
    const dx = x - L.x, dy = y - L.y, d = Math.hypot(dx, dy);
    if (d >= L.r || L.power <= 0) continue;
    if (L.a0 !== undefined && L.a1 !== undefined && d > 1) {
      let a = Math.atan2(dy, dx); const mid = (L.a0 + L.a1) / 2, half = (L.a1 - L.a0) / 2;
      a = Math.atan2(Math.sin(a - mid), Math.cos(a - mid)); if (Math.abs(a) > half) continue;
    }
    // line of sight: a wall cell between the light and the point blocks it (the point's own cell does not count)
    const steps = Math.ceil(d / (cell * 0.5)); let open = true;
    const tcx = Math.floor(x / cell), tcy = Math.floor(y / cell);
    for (let i = 1; i < steps; i++) { const px = L.x + dx * i / steps, py = L.y + dy * i / steps, cx = Math.floor(px / cell), cy = Math.floor(py / cell); if ((cx !== tcx || cy !== tcy) && blocks(cx, cy)) { open = false; break; } }
    if (!open) continue;
    const t = d / L.r, f = L.power * (t < 0.55 ? 1 - 0.25 * (t / 0.55) : 0.75 * (1 - (t - 0.55) / 0.45));
    dark *= 1 - Math.max(0, Math.min(1, f));
  }
  return 1 - dark;
}
/** Sprite tint for a zombie at this light level: pitch-black silhouette in the dark, fading to normal in light. */
export function silhouetteTint(lit: number): number | null {
  if (lit >= 0.45) return null;               // lit: normal colours
  if (lit <= 0.12) return 0x000000;           // dark: pure silhouette
  const v = Math.round(255 * (lit - 0.12) / 0.33); return (v << 16) | (v << 8) | v;
}
