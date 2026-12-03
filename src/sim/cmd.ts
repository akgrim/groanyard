/* Commands: what one player did in one tick. Packed to 7 small integers so a server can
   receive them cheaply and replay them exactly. */
import { Cmd } from './types';

export function makeCmd(mx: number, my: number, aimRad: number, fire: boolean, use: boolean, reload: boolean, swap: boolean): Cmd {
  const q = (v: number) => Math.max(-100, Math.min(100, Math.round(v * 100)));
  let a = aimRad; while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
  return { mx: q(mx), my: q(my), aim: Math.round(a * 1000), fire: fire ? 1 : 0, use: use ? 1 : 0, reload: reload ? 1 : 0, swap: swap ? 1 : 0 };
}
export function packCmd(c: Cmd): number[] { return [c.mx, c.my, c.aim, c.fire | (c.use << 1) | (c.reload << 2) | (c.swap << 3)]; }
export function unpackCmd(a: number[]): Cmd { const b = a[3] | 0; return { mx: a[0] | 0, my: a[1] | 0, aim: a[2] | 0, fire: b & 1, use: (b >> 1) & 1, reload: (b >> 2) & 1, swap: (b >> 3) & 1 }; }
