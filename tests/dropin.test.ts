/* Drop-in online play (Dec 3, Artur): join a running game, Commando after round 5, take over a saved player. */
import { describe, it, expect } from 'vitest';
import { Sim, newPlayer } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { kenoMap } from '../src/sim/maps';
import { makeCmd } from '../src/sim/cmd';
import { EMPTY_CMD } from '../src/sim/types';
import { writeWorld } from '../src/net/snapshot';
import { NetHost, NetClient, Link, Seat } from '../src/net/session';
import { snapshotWorld, restoreSim } from '../src/sim/saveState';

const J = (m: any) => JSON.parse(JSON.stringify(m));
function link(host: NetHost, name: string) {
  const q: (() => void)[] = [];
  let client!: NetClient;
  const proxy: Link = { id: name, sendRel: m => q.push(() => client.handle(J(m))), sendFast: m => q.push(() => client.handle(J(m))), close: () => {} };
  const up: Link = { id: name, sendRel: m => q.push(() => host.handle(proxy, J(m))), sendFast: m => q.push(() => host.handle(proxy, J(m))), close: () => host.drop(proxy) };
  client = new NetClient(up, name);
  return { client, proxy, flush: () => { while (q.length) q.shift()!(); } };
}
/** host-side drop-in policy, same as GameScene.wireDropIn */
function wire(host: NetHost, sim: Sim, mapId = 'keno', seed = 9) {
  const g = () => ({ mapId, seed, n: sim.world.players.length, names: sim.world.players.map(p => p.name), crews: sim.world.players.map(p => p.crew ?? 0) });
  const place = (s: Seat, k: number) => {
    let pi = -1;
    if (k >= 0 && sim.world.players[k]?.gone && sim.takeOver(k, s.name, 3, true)) pi = k;
    if (pi < 0) pi = sim.addPlayer(s.name, 2);
    if (pi < 0) { host.refuse(s, 'full'); return; }
    host.admit(s, pi, g());
  };
  host.onJoinMid = s => {
    const slots = sim.world.players.map((p, k) => ({ p, k })).filter(x => x.p.gone && x.k > 0).map(({ p, k }) => ({ k, name: p.name, points: p.points, round: sim.world.round, weapons: p.weapons.map(w => w.id) }));
    if (slots.length) host.offer(s, slots); else place(s, -1);
  };
  host.onPick = (s, k) => place(s, k);
}
function play(host: NetHost, sim: Sim, ticks: number, joiners: { c: ReturnType<typeof link>; m?: Sim }[]) {
  const lv = sim.level;
  for (let t = 0; t < ticks; t++) {
    for (const j of joiners) { if (j.m) { const cmd = makeCmd(Math.cos(t / 30), Math.sin(t / 30), 0, false, false, false, false); j.c.client.sendInput(cmd); } }
    for (const j of joiners) j.c.flush();
    sim.step(host.cmds(EMPTY_CMD, sim.world.players.length)); host.afterStep(sim.world);
    for (const j of joiners) {
      j.c.flush();
      if (j.m && j.c.client.fresh) { writeWorld(j.m.world, j.c.client.fresh, id => newPlayer(id, lv, id)); j.c.client.fresh = null; }
    }
  }
}

describe('drop-in', () => {
  it('a player joins a running solo game; after round 5 they get the Commando', () => {
    const level = buildLevel(kenoMap()), sim = Sim.create(level, 9, 1) as any;
    sim.world.players[0].inv = 1e9; sim.startRound(7);
    const host = new NetHost('QUICK1', 'Host'); host.started = true; wire(host, sim);
    const j = { c: link(host, 'Late') } as any;
    let start: any = null; j.c.client.onStart = (s: any) => { start = s; j.m = Sim.create(level, s.seed, s.n); };
    j.c.client.hello(); j.c.flush(); j.c.flush();
    expect(start).toMatchObject({ me: 1, n: 2, mid: true });
    const p = sim.world.players[1];
    expect(p.name).toBe('Late'); expect(p.weapons.map((w: any) => w.id)).toEqual(['m1911', 'commando']); expect(p.cur).toBe(1);
    expect(p.points).toBe(1500);
    const x0 = p.x;
    play(host, sim, 90, [j]);
    expect(Math.abs(sim.world.players[1].x - x0)).toBeGreaterThan(10);          // their inputs drive player 1
    expect(j.m.world.players.length).toBe(2); expect(j.m.world.round).toBe(sim.world.round);
  });
  it('before round 6 a late joiner gets only the pistol', () => {
    const level = buildLevel(kenoMap()), sim = Sim.create(level, 9, 1) as any; sim.startRound(3);
    expect(sim.world.players[sim.addPlayer('A', 1)].weapons.map((w: any) => w.id)).toEqual(['m1911']);
  });
  it('a re-hosted save offers the absent players; the joiner takes one over with its loadout and points', () => {
    const level = buildLevel(kenoMap()), a = Sim.create(level, 9, 3) as any;
    a.world.players[2].points = 7777; a.world.players[2].name = 'Old'; a.world.players[2].weapons.push({ id: 'commando', up: true, mag: 30, res: 100, upT: 0 });
    const saved = J(snapshotWorld(a));
    saved.players.forEach((p: any, i: number) => { if (i > 0) { p.gone = true; p.out = true; } });
    const sim = restoreSim(level, saved) as any;
    expect(sim.activeCount()).toBe(1);
    const host = new NetHost('QUICK2', 'Host'); host.started = true; wire(host, sim);
    const j = { c: link(host, 'New') } as any;
    let offer: any = null, start: any = null;
    j.c.client.onOffer = (s: any) => (offer = s); j.c.client.onStart = (s: any) => { start = s; j.m = Sim.create(level, s.seed, s.n); };
    j.c.client.hello(); j.c.flush(); j.c.flush();
    expect(offer.map((o: any) => o.name)).toEqual(['Player 2', 'Old']);
    j.c.client.pick(2); j.c.flush(); j.c.flush();
    expect(start).toMatchObject({ me: 2, n: 3 });
    const p = sim.world.players[2];
    expect(p).toMatchObject({ name: 'New', points: 7777, gone: false, out: false });
    expect(p.weapons.some((w: any) => w.id === 'commando' && w.up)).toBe(true);
    expect(sim.world.players[1].gone).toBe(true);                               // still absent; the host can carry on
    play(host, sim, 30, [j]);
    expect(j.m.world.players[1].gone).toBe(true); expect(j.m.world.players[2].points).toBe(sim.world.players[2].points);
  });
  it('joining fresh into a save keeps the absent players parked', () => {
    const level = buildLevel(kenoMap()), a = Sim.create(level, 9, 2) as any;
    const saved = J(snapshotWorld(a)); saved.players[1].gone = true; saved.players[1].out = true;
    const sim = restoreSim(level, saved) as any;
    const host = new NetHost('QUICK3', 'Host'); host.started = true; wire(host, sim);
    const j = { c: link(host, 'Fresh') } as any; let start: any = null;
    j.c.client.onOffer = () => j.c.client.pick(-1); j.c.client.onStart = (s: any) => (start = s);
    j.c.client.hello(); for (let i = 0; i < 4; i++) j.c.flush();
    expect(start.me).toBe(2); expect(sim.world.players[1].gone).toBe(true); expect(sim.activeCount()).toBe(2);
  });
  it('a player who leaves is parked (not respawned as an empty body) and can be taken over', () => {
    const level = buildLevel(kenoMap()), sim = Sim.create(level, 9, 2) as any;
    sim.setGone(1); sim.respawnSpectators();
    expect(sim.world.players[1]).toMatchObject({ gone: true, out: true });
  });
});
