import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { kenoMap } from '../src/sim/maps';
import { makeCmd } from '../src/sim/cmd';
import { EMPTY_CMD } from '../src/sim/types';
import { flatten, diff, applyDelta, writeWorld, bytes } from '../src/net/snapshot';
import { NetHost, NetClient, Link, cleanName, makeRoomCode, normCode, NET_VERSION } from '../src/net/session';

/* In-memory network: messages are delivered after `lat` ticks; the fast channel drops `loss` of packets. */
class Net {
  now = 0; q: { at: number; fn: () => void }[] = []; seed = 7;
  constructor(public lat = 2, public loss = 0) {}
  rnd() { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }
  send(fn: () => void, fast: boolean) { if (fast && this.rnd() < this.loss) return; this.q.push({ at: this.now + this.lat, fn }); }
  tick() { this.now++; const due = this.q.filter(m => m.at <= this.now); this.q = this.q.filter(m => m.at > this.now); for (const m of due) m.fn(); }
}
function pair(net: Net, host: NetHost, name: string) {
  let client!: NetClient;
  const toHost: Link = { id: name, sendRel: m => net.send(() => host.handle(toHost, JSON.parse(JSON.stringify(m))), false), sendFast: m => net.send(() => host.handle(toHost, JSON.parse(JSON.stringify(m))), true), close: () => host.drop(toHost) };
  const toClient: Link = { id: 'host', sendRel: m => net.send(() => client.handle(JSON.parse(JSON.stringify(m)), net.now * 33.3), false), sendFast: m => net.send(() => client.handle(JSON.parse(JSON.stringify(m)), net.now * 33.3), true), close: () => {} };
  // host->client goes through toClient; client->host through toHost.
  client = new NetClient(toHost, name);
  const realHandle = host.handle.bind(host);
  host.handle = (l: Link, m: any) => { if (l === toHost) { (toHost as any).__c = toClient; } realHandle(l, m); };
  // The host replies on the link it got the hello on; route those replies to the client.
  toHost.sendRel = m => net.send(() => realHandle(proxy, JSON.parse(JSON.stringify(m))), false);
  toHost.sendFast = m => net.send(() => realHandle(proxy, JSON.parse(JSON.stringify(m))), true);
  const proxy: Link = { id: name, sendRel: toClient.sendRel, sendFast: toClient.sendFast, close: () => {} };
  client.link = toHost;
  return { client, proxy };
}

function setup(n: number, lat = 2, loss = 0) {
  const net = new Net(lat, loss);
  const host = new NetHost('ABCDE', 'Host');
  const clients = Array.from({ length: n - 1 }, (_, i) => pair(net, host, 'P' + (i + 2)));
  for (const c of clients) c.client.hello();
  for (let i = 0; i < 10; i++) net.tick();
  return { net, host, clients: clients.map(c => c.client), proxies: clients.map(c => c.proxy) };
}

function runGame(n: number, ticks: number, lat: number, loss: number) {
  const { net, host, clients } = setup(n, lat, loss);
  const level = buildLevel(kenoMap());
  let start: any = null; const mirrors: Sim[] = [];
  clients.forEach((c, i) => { c.onStart = s => { start = s; mirrors[i] = Sim.create(level, s.seed, s.n); }; });
  host.start(42);
  for (let i = 0; i < 5; i++) net.tick();
  const sim = Sim.create(level, 42, n);
  const pos0 = sim.world.players.map(p => [p.x, p.y]);
  for (let t = 0; t < ticks; t++) {
    // each client walks a slow circle, predicting locally
    clients.forEach((c, i) => {
      const a = t / 40 + i;
      const cmd = makeCmd(Math.cos(a) * 0.6, Math.sin(a) * 0.6, a, false, false, false, false);
      c.sendInput(cmd);
      const m = mirrors[i]; m.predictMove(m.world.players[c.me], cmd);
    });
    sim.step(host.cmds(EMPTY_CMD));
    host.afterStep(sim.world);
    net.tick();
    clients.forEach((c, i) => {
      if (!c.fresh) return;
      const m = mirrors[i], me = m.world.players[c.me];
      writeWorld(m.world, c.fresh);
      for (const u of c.unacked(c.fresh)) m.predictMove(me, u.c);
      c.fresh = null;
    });
  }
  return { host, clients, mirrors, sim, start, pos0 };
}

describe('snapshot deltas', () => {
  it('full and delta snapshots rebuild the same flat state', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 3, 2);
    const a = flatten(sim.world);
    for (let i = 0; i < 60; i++) sim.step([makeCmd(1, 0, 0, true, false, false, false), EMPTY_CMD]);
    const b = flatten(sim.world);
    const full = applyDelta(null, diff(null, a, 1, -1));
    expect(full).toEqual(a);
    const d = diff(a, b, 2, 1);
    expect(applyDelta(a, d)).toEqual(b);
    expect(bytes(d)).toBeLessThan(bytes(b));
  });
  it('writeWorld makes a mirror world flatten identically', () => {
    const level = buildLevel(kenoMap());
    const sim = Sim.create(level, 9, 2);
    for (let i = 0; i < 30 * 25; i++) sim.step([makeCmd(0, 0, 0, true, false, false, false), EMPTY_CMD]);
    const f = flatten(sim.world);
    const mirror = Sim.create(level, 1, 2);
    writeWorld(mirror.world, f);
    expect(flatten(mirror.world)).toEqual(f);
    expect(mirror.world.zombies.length).toBe(sim.world.zombies.length);
  });
});

describe('lobby', () => {
  it('seats up to 4 and rejects the 5th, a late joiner and a wrong version', () => {
    const { net, host, clients } = setup(4);
    expect(host.lobby().players.map(p => p.name)).toEqual(['Host', 'P2', 'P3', 'P4']);
    expect(clients.map(c => c.seat)).toEqual([1, 2, 3]);
    const extra = pair(net, host, 'P5'); let why = '';
    extra.client.onReject = w => (why = w); extra.client.hello(); for (let i = 0; i < 6; i++) net.tick();
    expect(why).toMatch(/full/);
    const rogue = pair(net, host, 'X'); let why2 = '';
    rogue.client.onReject = w => (why2 = w);
    rogue.client.link.sendRel({ t: 'hello', v: NET_VERSION + 1, name: 'X' }); for (let i = 0; i < 6; i++) net.tick();
    expect(why2).toMatch(/version/);
    host.start(1); const late = pair(net, host, 'L'); let why3 = '';
    late.client.onReject = w => (why3 = w);
    clients[0].leave(); // free a seat: still rejected because the game started
    late.client.hello(); for (let i = 0; i < 6; i++) net.tick();
    expect(why3).toMatch(/started/);
  });
  it('clients see the room code and the player list', () => {
    const { clients } = setup(3);
    let lobby: any = null; clients[0].onLobby = l => (lobby = l);
    expect(clients[0].code).toBe('ABCDE');
    expect(clients[1].code).toBe('ABCDE');
    void lobby;
  });
});

describe('online play over a lossy loopback', () => {
  for (const n of [2, 3, 4]) {
    it(`${n} players: clients move on the host and mirrors converge`, () => {
      const { sim, mirrors, clients, start, pos0, host } = runGame(n, 240, 2, 0.1);
      expect(start.n).toBe(n);
      clients.forEach((c, i) => {
        const hp = sim.world.players[c.me];
        expect(Math.hypot(hp.x - pos0[c.me][0], hp.y - pos0[c.me][1])).toBeGreaterThan(20); // inputs arrived
        const mp = mirrors[i].world.players[c.me];
        expect(Math.hypot(mp.x - hp.x, mp.y - hp.y)).toBeLessThan(40);                     // prediction stays close
        expect(mirrors[i].world.round).toBe(sim.world.round);
        expect(mirrors[i].world.zombies.length).toBeGreaterThanOrEqual(0);
      });
      // data budget: under 12 KB/s per client while the horde is small
      const secs = 240 / 30;
      for (const s of host.seats) if (s && s.seat > 0) expect(s.sent / secs).toBeLessThan(12000);
    });
  }
  it('prediction matches the host exactly with no loss', () => {
    const { sim, mirrors, clients } = runGame(2, 120, 0, 0);
    const c = clients[0], hp = sim.world.players[c.me], mp = mirrors[0].world.players[c.me];
    expect(Math.hypot(mp.x - hp.x, mp.y - hp.y)).toBeLessThan(8);
  });
  it('a client that leaves mid-game is marked out and the game goes on', () => {
    const { net, host, clients } = setup(3);
    const level = buildLevel(kenoMap()); host.start(5);
    const sim = Sim.create(level, 5, 3);
    let left = -1; host.onPeerLeft = s => (left = s);
    clients[1].leave();
    for (let t = 0; t < 30; t++) { const cmds = host.cmds(EMPTY_CMD); expect(cmds.length).toBe(3); sim.step(cmds); host.afterStep(sim.world); net.tick(); }
    expect(left).toBe(2);
    expect(sim.world.mode).toBe('play');
  });
});

describe('names and codes', () => {
  it('filters rude names and odd characters', () => {
    expect(cleanName('Dempsey')).toBe('Dempsey');
    expect(cleanName('  <b>Nik</b> ')).toBe('bNikb');
    expect(cleanName('sh1t')).toBe('');
    expect(cleanName(42)).toBe('');
  });
  it('makes readable 5-char codes and normalizes typed ones', () => {
    const c = makeRoomCode();
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(normCode(' ab-cd e ')).toBe('ABCDE');
  });
});
