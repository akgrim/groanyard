/* Commands: what one player did in one tick. Packed to small integers so a server can
   receive them cheaply and replay them exactly. */
import { Cmd } from './types';

export function makeCmd(mx: number, my: number, aimRad: number, fire: boolean, use: boolean, reload: boolean, swap: boolean, nade = false, aiming = false, power = 0, sticky = false, clay = false, knife = false, sprint = false): Cmd {
  const q = (v: number) => Math.max(-100, Math.min(100, Math.round(v * 100)));
  let a = aimRad; while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
  return {
    mx: q(mx), my: q(my), aim: Math.round(a * 1000),
    fire: fire ? 1 : 0, use: use ? 1 : 0, reload: reload ? 1 : 0, swap: swap ? 1 : 0,
    nade: nade ? 1 : 0, aiming: aiming ? 1 : 0, power: Math.max(0, Math.min(100, Math.round(power))),
    sticky: sticky ? 1 : 0, clay: clay ? 1 : 0, knife: knife ? 1 : 0, sprint: sprint ? 1 : 0
  };
}
export function packCmd(c: Cmd): number[] {
  const flags = (c.fire & 1) | ((c.use & 1) << 1) | ((c.reload & 1) << 2) | ((c.swap & 1) << 3) | ((c.nade & 1) << 4) | ((c.aiming & 1) << 5) | ((c.sticky & 1) << 6) | ((c.clay & 1) << 7);
  const flags2 = ((c.knife || 0) & 1) | (((c.sprint || 0) & 1) << 1);
  return [c.mx, c.my, c.aim, flags, c.power | 0, flags2];
}
export function unpackCmd(a: number[]): Cmd {
  const b = a[3] | 0, b2 = a[5] | 0;
  return {
    mx: a[0] | 0, my: a[1] | 0, aim: a[2] | 0,
    fire: b & 1, use: (b >> 1) & 1, reload: (b >> 2) & 1, swap: (b >> 3) & 1,
    nade: (b >> 4) & 1, aiming: (b >> 5) & 1, sticky: (b >> 6) & 1, clay: (b >> 7) & 1, power: a[4] | 0,
    knife: b2 & 1, sprint: (b2 >> 1) & 1
  };
}
