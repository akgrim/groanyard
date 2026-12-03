/* Per-tick cost of the sim (rounds 1-8, all doors open, a god-mode shooter). Spikes here are what a phone feels as a hitch. */
import { writeFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap, EMPTY_CMD } from '../src/sim';

describe('sim step cost', () => {
  it('no tick is a spike (p99 and max printed; loose bounds so CI noise cannot fail it)', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 21, 1), w = sim.world, lv = sim.level, p = w.players[0];
    for (let i = 0; i < lv.doors.length; i++) w.doorsOpen[i] = true; w.power = true; (sim as any).world.navDirty = true;
    const ms: number[] = [], worst: { t: number; round: number; z: number }[] = [];
    for (let t = 0; t < 30 * 60 * 6 && w.round < 9; t++) {
      p.hp = p.maxhp; p.downed = false; p.inv = 99; const ws = p.weapons[p.cur]; if (ws) ws.res = 999;
      let best = null as any, bd = 1e9;
      for (const z of w.zombies) { if (z.hp <= 0 || z.f !== p.f) continue; const d = Math.hypot(z.x - p.x, z.y - p.y); if (d < bd) { bd = d; best = z; } }
      const aim = best ? Math.atan2(best.y - p.y, best.x - p.x) : p.ang;
      const a = performance.now();
      sim.step([{ ...EMPTY_CMD, aim: Math.round(aim * 1000), fire: best && bd < 600 ? 1 : 0, reload: ws && ws.mag === 0 ? 1 : 0, mx: t % 90 < 45 ? 60 : -60 }]);
      const d = performance.now() - a; ms.push(d); if (d > 4) worst.push({ t, round: w.round, z: w.zombies.length });
    }
    const s = [...ms].sort((a, b) => a - b), q = (k: number) => s[Math.min(s.length - 1, Math.floor(s.length * k))];
    writeFileSync(process.env.PERF_OUT || '/tmp/perf.txt', `SIM STEP ms: n=${ms.length} p50=${q(0.5).toFixed(3)} p99=${q(0.99).toFixed(3)} p99.9=${q(0.999).toFixed(3)} max=${s[s.length - 1].toFixed(2)} over4ms=${worst.length} ${JSON.stringify(worst.slice(-12))}\n`);
    expect(s[s.length - 1]).toBeLessThan(400);
  }, 240000);
});
