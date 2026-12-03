import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, kenoMap, EMPTY_CMD } from '../src/sim';
import { flatten, writeWorld } from '../src/net/snapshot';

const fire = { ...EMPTY_CMD, fire: 1 };
function setup() {
  const sim = Sim.create(buildLevel(kenoMap()), 4), w = sim.world, p = w.players[0];
  w.roundState = 'break' as any; w.breakT = 9999; w.zombies.length = 0; p.inv = 999;
  return { sim, w, p };
}
describe('empty mag: fire the mag, one hammer click, then reload', () => {
  it('does not auto-reload after the last round; the next pull clicks, then the reload starts', () => {
    const { sim, w, p } = setup(), ws = p.weapons[p.cur]; ws.mag = 2; const res0 = ws.res;
    const evs: any[] = [];
    for (let i = 0; i < 60 && ws.mag > 0; i++) { sim.step([fire]); evs.push(...w.events); sim.step([EMPTY_CMD]); evs.push(...w.events); }
    expect(ws.mag).toBe(0);
    for (let i = 0; i < 10; i++) { sim.step([EMPTY_CMD]); evs.push(...w.events); }
    expect(p.reloadT).toBe(0);                       // no auto reload yet
    expect(evs.some(e => e.type === 'empty')).toBe(false);
    sim.step([fire]); const clickEv = w.events.filter(e => e.type === 'empty');
    expect(clickEv.length).toBe(1); expect(clickEv[0].s).toBe(ws.id);
    expect(p.reloadT).toBe(0);                       // the click comes first
    let started = -1; for (let i = 0; i < 20; i++) { sim.step([fire]); if (w.events.some(e => e.type === 'empty')) throw new Error('second click'); if (p.reloadT > 0) { started = i; break; } }
    expect(started).toBeGreaterThanOrEqual(0); expect(started).toBeLessThan(10);
    for (let i = 0; i < 200 && p.reloadT > 0; i++) sim.step([EMPTY_CMD]);
    expect(ws.mag).toBeGreaterThan(0); expect(ws.res).toBeLessThan(res0);
  });
  it('a manual reload still works any time (half mag, and empty before the click)', () => {
    const { sim, p } = setup(), ws = p.weapons[p.cur]; ws.mag = 3;
    sim.step([{ ...EMPTY_CMD, reload: 1 }]); expect(p.reloadT).toBeGreaterThan(0);
    for (let i = 0; i < 200 && p.reloadT > 0; i++) sim.step([EMPTY_CMD]);
    ws.mag = 0; sim.step([{ ...EMPTY_CMD, reload: 1 }]); expect(p.reloadT).toBeGreaterThan(0);
  });
  it('with no reserve the click repeats and nothing reloads', () => {
    const { sim, w, p } = setup(), ws = p.weapons[p.cur]; ws.mag = 0; ws.res = 0;
    let clicks = 0; for (let i = 0; i < 60; i++) { sim.step([fire]); clicks += w.events.filter(e => e.type === 'empty').length; }
    expect(clicks).toBeGreaterThanOrEqual(2); expect(p.reloadT).toBe(0);
  });
  it('online: the reload timer the ring reads reaches the client through the snapshot', () => {
    const { sim, p } = setup(), ws = p.weapons[p.cur]; ws.mag = 0;
    sim.step([fire]); for (let i = 0; i < 10 && p.reloadT <= 0; i++) sim.step([fire]);
    expect(p.reloadT).toBeGreaterThan(0);
    const client = Sim.create(buildLevel(kenoMap()), 4);
    writeWorld(client.world, flatten(sim.world));
    expect(client.world.players[0].reloadT).toBeGreaterThan(0);
  });
});
