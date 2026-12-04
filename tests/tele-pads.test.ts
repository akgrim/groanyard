import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { kenoMap } from '../src/sim/maps';
import { parseMap, serializeMap, CODE } from '../src/sim/map';
import { TELE_LINK_HOLD } from '../src/sim/tele';
import { EditorModel } from '../src/editor/model';

/** Keno with its teleporter needing 3 pads, added the way the editor does it */
function threePadKeno() {
  const m = new EditorModel(kenoMap());
  let tf = -1, ti = -1; m.map.floors.forEach((F, fi) => F.objects.forEach((o, i) => { if (o.t === 'tel') { tf = fi; ti = i; } }));
  const pad = m.map.floors.flatMap((F, fi) => F.objects.filter(o => o.t === 'pad').map(o => [fi, o.x, o.y] as [number, number, number]))[0];
  const F = m.map.floors[pad[0]], free: [number, number][] = [];
  for (let y = 1; y < F.rows - 1 && free.length < 2; y++) for (let x = 1; x < F.cols - 1 && free.length < 2; x++)
    if (F.cells[y * F.cols + x] === CODE.walk && Math.abs(x - pad[1]) + Math.abs(y - pad[2]) > 6 && !F.objects.some(o => o.x === x && o.y === y) && !free.some(q => Math.abs(q[0] - x) + Math.abs(q[1] - y) < 6)) free.push([x, y]);
  m.linkPad(tf, ti, pad[0], pad[1], pad[2]);
  for (const [x, y] of free) m.linkPad(tf, ti, pad[0], x, y);
  return { map: parseMap(JSON.parse(JSON.stringify(serializeMap(m.map)))), m, tf, ti };
}

describe('W: teleporter with several link pads', () => {
  it('editor link list saves, and the level knows all three pads', () => {
    const { map, m, tf, ti } = threePadKeno();
    expect(m.telPads(tf, ti).length).toBe(3);
    const lv = buildLevel(map);
    expect(lv.telePads.length).toBe(3);
  });
  it('unlocks only after every pad is linked', () => {
    const sim = Sim.create(buildLevel(threePadKeno().map), 5);
    const w = sim.world, lv = sim.level, p = w.players[0];
    w.power = true;
    const ticks = Math.ceil(TELE_LINK_HOLD * 30) + 2;
    const holdAt = (s: { f: number; x: number; y: number }) => { p.f = s.f; p.x = s.x; p.y = s.y; w.tele.hold = 0; for (let i = 0; i < ticks; i++) { const pr = sim.prompt(p); if (pr?.kind === 'tele' && pr.hold) sim.holdTele(p, pr); } };
    holdAt(lv.teleStage!);
    expect(w.tele.phase).toBe('await_pad');
    holdAt(lv.telePads[0]); expect(w.tele.phase).toBe('await_pad');
    holdAt(lv.telePads[0]); expect(w.tele.pads).toBe(1); // the same pad twice does not count
    holdAt(lv.telePads[2]); expect(w.tele.phase).toBe('await_pad');
    p.f = lv.teleStage!.f; p.x = lv.teleStage!.x; p.y = lv.teleStage!.y;
    expect(sim.telePrompt(p, 'stage')!.can).toBe(false);
    holdAt(lv.telePads[1]);
    expect(w.tele.phase).toBe('ready');
    p.f = lv.teleStage!.f; p.x = lv.teleStage!.x; p.y = lv.teleStage!.y;
    expect(sim.telePrompt(p, 'stage')!.can).toBe(true);
  });
  it('a pad not on the teleporter list does nothing', () => {
    const { m, tf, ti } = threePadKeno();
    const list = m.telPads(tf, ti); m.linkPad(tf, ti, list[2][0], list[2][1], list[2][2], true); // unlink pad 3 (stays placed)
    const lv = buildLevel(parseMap(JSON.parse(JSON.stringify(serializeMap(m.map)))));
    expect(lv.telePads.length).toBe(2);
  });
});
