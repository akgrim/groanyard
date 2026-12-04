/* Dec 3 evening batch (Artur): goal banner text, characters + colours, host hands out distinct characters, snapshot carries them. */
import { describe, it, expect } from 'vitest';
import { Sim, buildLevel, houseMap } from '../src/sim';
import { goalText } from '../src/game/goal';
import { pickCrew, CREW_COLORS, CREW_CSS } from '../src/game/portrait';
import { NetHost } from '../src/net/session';
import { flatten, writeWorld } from '../src/net/snapshot';

const fresh = (seed: number, n = 1) => Sim.create(buildLevel(houseMap()), seed, n) as any;

describe('round goal banner', () => {
  it('counts down the break, then counts zombies left', () => {
    const sim = fresh(3), w = sim.world;
    w.roundState = 'break'; w.breakT = 6.2; w.round = 2;
    expect(goalText(w, 0, sim.level).main).toBe('Round 3 starts in 7 s: rebuild boards and spend points');
    sim.startRound(3); w.zombies.length = 0; w.spawned = 4;
    expect(goalText(w, 0, sim.level).main).toBe(`Round 3: ${w.toSpawn - 4} zombies left`);
  });
  it('points at the next objective: power first, then Pack-a-Lunch', () => {
    const sim = fresh(3), w = sim.world;
    if (sim.level.hasPower) { w.power = false; expect(goalText(w, 0, sim.level).next).toMatch(/power/); }
    w.power = true;
    expect(goalText(w, 0, sim.level).next).toMatch(/Pack-a-Lunch|Jugger-Nog|survive/);
  });
  it('shouts when you or a teammate is down', () => {
    const sim = fresh(4, 2), w = sim.world;
    w.players[1].downed = true; w.players[1].name = 'Bea';
    expect(goalText(w, 0, sim.level)).toMatchObject({ main: 'Revive Bea! Hold Use next to them', tone: 'bad' });
    w.players[0].downed = true; w.players[0].bleedT = 30.2;
    expect(goalText(w, 0, sim.level).main).toBe('You are down! Hold on for a revive (31 s)');
  });
});

describe('characters and colours', () => {
  it('four distinct colours', () => { expect(new Set(CREW_COLORS).size).toBe(4); expect(new Set(CREW_CSS).size).toBe(4); });
  it('pickCrew never returns a taken character while one is free', () => {
    for (let t = 0; t < 200; t++) {
      const taken = [0, 1, 2, 3].filter(() => Math.random() < 0.6).slice(0, 3);
      expect(taken).not.toContain(pickCrew(taken));
    }
  });
  it('pickCrew is random across all four when nothing is taken', () => {
    const seen = new Set<number>(); for (let i = 0; i < 200; i++) seen.add(pickCrew([])); expect(seen.size).toBe(4);
  });
  it('the host gives every player a different character and sends it in start', () => {
    const host = new NetHost('ABCDE', 'Host');
    const sent: any[] = [];
    for (let i = 0; i < 3; i++) { const link = { id: 'l' + i, sendRel: (m: any) => sent.push(m), sendFast: () => {}, close: () => {} }; host.handle(link, { t: 'hello', v: 5, name: 'P' + i }); }
    const { crews } = host.start(1);
    expect(crews.length).toBe(4); expect(new Set(crews).size).toBe(4);
    const starts = sent.filter(m => m.t === 'start');
    expect(starts.length).toBe(3); for (const s of starts) expect(s.crews).toEqual(crews);
  });
  it('snapshots carry each player character', () => {
    const a = fresh(5, 2), b = fresh(5, 2);
    a.world.players[0].crew = 2; a.world.players[1].crew = 0;
    writeWorld(b.world, flatten(a.world));
    expect(b.world.players.map((p: any) => p.crew)).toEqual([2, 0]);
  });
});
