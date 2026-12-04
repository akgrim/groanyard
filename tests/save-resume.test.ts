/* Solo Save and Quit (Dec 3, Artur): the whole sim state survives JSON and a resumed game plays on identically. */
import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, houseMap } from '../src/sim';
import { makeCmd } from '../src/sim';
import { autopilot } from './autopilot';
// pure (no hidden state) driver for the part after the save, so both copies get identical inputs
const bot = (w: any, pi: number, t: number) => {
  const p = w.players[pi]; let best: any = null, bd = 1e9;
  for (const z of w.zombies) if (z.f === p.f && z.hp > 0) { const d = Math.hypot(z.x - p.x, z.y - p.y); if (d < bd) { bd = d; best = z; } }
  const ws = p.weapons[p.cur];
  if (!best) return makeCmd(Math.cos(t / 40), Math.sin(t / 55), p.ang, false, false, false, false);
  const aim = Math.atan2(best.y - p.y, best.x - p.x), back = bd < 110 ? -1 : 0;
  return makeCmd(back * Math.cos(aim), back * Math.sin(aim), aim, ws.mag > 0, false, ws.mag === 0, false, false, false, 0, false, ws.mag === 0 && ws.res === 0 && bd < 60);
};
import { snapshotWorld, restoreSim } from '../src/sim/saveState';

describe('save and resume', () => {
  it('a resumed game continues tick-for-tick like the original', () => {
    const lv = () => buildLevel(houseMap());
    const a = Sim.create(lv(), 77, 1) as any;
    const ap = autopilot(a); a.world.players[0].inv = 0;
    for (let i = 0; i < 30 * 90; i++) a.step([ap(0)]);
    expect(a.world.round).toBeGreaterThanOrEqual(2); expect(a.world.tick).toBe(30 * 90);
    const saved = JSON.parse(JSON.stringify(snapshotWorld(a)));
    const b = restoreSim(lv(), saved) as any;
    expect(JSON.stringify(b.world)).toBe(JSON.stringify(a.world));
    for (let i = 0; i < 30 * 60; i++) { const t = 30 * 90 + i; a.step([bot(a.world, 0, t)]); b.step([bot(b.world, 0, t)]); }
    expect(b.world.round).toBe(a.world.round); expect(a.world.players[0].kills).toBeGreaterThan(5);
    expect(b.world.players[0].points).toBe(a.world.players[0].points);
    expect(JSON.stringify(b.world)).toBe(JSON.stringify(a.world));
  });
});
