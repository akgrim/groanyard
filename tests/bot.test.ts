/* Headless input bot: buys every door, the power, perks and the box on Keno, then plays rounds 1-5
   through the real sim with plain commands, watching for softlocks (rounds that never end,
   zombies that never arrive, doors/buys that don't react). */
import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap, EMPTY_CMD, CELL as C, CODE, DT } from '../src/sim';
import type { Cmd } from '../src/sim';

function walkNear(sim: Sim, f: number, cx: number, cy: number): { x: number; y: number } | null {
  const F = sim.level.floors[f];
  for (let r = 1; r <= 2; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= F.cols || y >= F.rows) continue;
    if (F.grid[y * F.cols + x] === CODE.walk) return { x: (x + 0.5) * C, y: (y + 0.5) * C };
  }
  return null;
}
function press(sim: Sim, ticks = 3, extra: Partial<Cmd> = {}) {
  const p = sim.world.players[0];
  for (let i = 0; i < ticks; i++) sim.step([{ ...EMPTY_CMD, aim: Math.round(p.ang * 1000), use: i === 0 ? 1 : 0, ...extra }]);
}
const hold = (sim: Sim, f: number, x: number, y: number) => { const p = sim.world.players[0]; p.f = f; p.x = x; p.y = y; };

describe('input bot on Keno', () => {
  for (const seed of [3, 11]) it(`buys everything and survives rounds 1-5 without a softlock (seed ${seed})`, () => {
    const sim = Sim.create(buildLevel(kenoMap()), seed, 1), w = sim.world, lv = sim.level, p = w.players[0];
    const log: string[] = [];
    p.points = 999999;
    w.breakT = 9999; // shopping first
    // power
    for (const st of lv.stations.filter(s => s.kind === 'power')) { const q = walkNear(sim, st.f, st.cx, st.cy)!; hold(sim, st.f, q.x, q.y); press(sim, 4); }
    expect(w.power, 'power switch flips').toBe(true);
    // every door
    for (const d of lv.doors) {
      if (w.doorsOpen[d.id]) continue;
      let opened = false;
      for (const [cx, cy] of d.cells) {
        const q = walkNear(sim, d.f, cx, cy); if (!q) continue;
        hold(sim, d.f, q.x, q.y); press(sim, 4);
        if (w.doorsOpen[d.id]) { opened = true; break; }
      }
      if (!opened) log.push('door did not open: ' + d.name);
    }
    expect(log).toEqual([]);
    expect(w.doorsOpen.every(Boolean)).toBe(true);
    // perks + wall guns
    for (const st of lv.stations.filter(s => s.kind === 'perk' || s.kind === 'gun')) {
      const before = p.points; const q = walkNear(sim, st.f, st.cx, st.cy)!; hold(sim, st.f, q.x, q.y); press(sim, 4);
      if (p.points === before && st.kind === 'perk' && !p.perks[st.ref]) log.push('perk not bought: ' + st.ref);
      for (let i = 0; i < 90; i++) sim.step([{ ...EMPTY_CMD }]); // let drink / swap animations finish
    }
    expect(log).toEqual([]);
    // mystery box: open, wait, take
    const box = lv.stations[w.crate.station];
    { const q = walkNear(sim, box.f, box.cx, box.cy)!; hold(sim, box.f, q.x, q.y); press(sim, 2); }
    expect(w.crate.state).not.toBe('idle');
    for (let i = 0; i < 30 * 8 && w.crate.state === 'spin'; i++) sim.step([{ ...EMPTY_CMD }]);
    press(sim, 3);
    for (let i = 0; i < 30 * 12 && w.crate.state !== 'idle'; i++) sim.step([{ ...EMPTY_CMD }]);
    expect(['idle', 'gone', 'moving', 'teddy'].includes(w.crate.state as string) || w.crate.state !== 'spin').toBe(true);

    // ---- play: stand in the lobby, shoot the nearest zombie, never die (god mode), watch the rounds ----
    hold(sim, lv.pspawn.f, lv.pspawn.x, lv.pspawn.y);
    w.breakT = 1;
    let roundStart = w.time, lastRound = w.round;
    const firstSeen = new Map<number, number>();
    const limit = 30 * 60 * 30; // 30 game minutes
    for (let t = 0; t < limit && w.round < 6; t++) {
      p.hp = p.maxhp; p.downed = false; p.inv = 99; p.f = lv.pspawn.f;
      const ws = p.weapons[p.cur]; if (ws) ws.res = 999;
      let best = null as null | { x: number; y: number }, bd = 1e9;
      for (const z of w.zombies) { if (z.hp <= 0 || z.f !== p.f) continue; const d = Math.hypot(z.x - p.x, z.y - p.y); if (d < bd) { bd = d; best = z; } if (!firstSeen.has(z.id)) firstSeen.set(z.id, w.time); }
      const aim = best ? Math.atan2(best.y - p.y, best.x - p.x) : p.ang;
      sim.step([{ ...EMPTY_CMD, aim: Math.round(aim * 1000), fire: best && bd < 600 ? 1 : 0, reload: ws && ws.mag === 0 ? 1 : 0 }]);
      if (w.mode === 'over') { log.push('game over despite god mode at round ' + w.round); break; }
      if (w.round !== lastRound) { lastRound = w.round; roundStart = w.time; }
      if (w.roundState === 'active' && w.time - roundStart > 300) {
        const alive = w.zombies.filter(z => z.hp > 0).map(z => `${z.type}@f${z.f}:${Math.round(z.x / C)},${Math.round(z.y / C)} ${z.state}`);
        log.push(`round ${w.round} has run 300 s: ${alive.length} alive [${alive.slice(0, 6).join('; ')}] toSpawn ${w.toSpawn} spawned ${w.spawned}`);
        break;
      }
      // a zombie alive for 150 s that never reached us is stuck
      for (const z of w.zombies) {
        const s = firstSeen.get(z.id);
        if (z.hp > 0 && s != null && w.time - s > 150) { log.push(`stuck ${z.type} on f${z.f} at ${Math.round(z.x / C)},${Math.round(z.y / C)} (${z.state})`); firstSeen.set(z.id, 1e9); }
      }
    }
    expect(log, log.join('\n')).toEqual([]);
    expect(w.round).toBeGreaterThanOrEqual(6);
  }, 240000);

  it('with every door still shut, rounds 1-4 still end (no zombie waits behind a closed door)', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 5, 1), w = sim.world, lv = sim.level, p = w.players[0];
    let roundStart = 0, lastRound = 0; const log: string[] = [];
    for (let t = 0; t < 30 * 60 * 20 && w.round < 5; t++) {
      p.hp = p.maxhp; p.downed = false; p.inv = 99; const ws = p.weapons[p.cur]; if (ws) ws.res = 999;
      let best = null as null | { x: number; y: number }, bd = 1e9;
      for (const z of w.zombies) { if (z.hp <= 0 || z.f !== p.f) continue; const d = Math.hypot(z.x - p.x, z.y - p.y); if (d < bd) { bd = d; best = z; } }
      const aim = best ? Math.atan2(best.y - p.y, best.x - p.x) : p.ang;
      sim.step([{ ...EMPTY_CMD, aim: Math.round(aim * 1000), fire: best && bd < 600 ? 1 : 0, reload: ws && ws.mag === 0 ? 1 : 0 }]);
      if (w.round !== lastRound) { lastRound = w.round; roundStart = w.time; }
      if (w.roundState === 'active' && w.time - roundStart > 300) {
        log.push(`round ${w.round} stuck: ` + w.zombies.filter(z => z.hp > 0).map(z => `f${z.f}:${Math.round(z.x / C)},${Math.round(z.y / C)} ${z.state}`).slice(0, 6).join('; ')); break;
      }
    }
    expect(log, log.join('\n')).toEqual([]);
    expect(`round ${w.round} mode ${w.mode} t ${w.time.toFixed(0)} state ${w.roundState} hp ${p.hp} down ${p.downed} out ${p.out}`).toMatch(/round [5-9]/);
    expect(lv.doors.some(d => !w.doorsOpen[d.id])).toBe(true);
  }, 240000);
});
