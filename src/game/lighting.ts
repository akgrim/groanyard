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
