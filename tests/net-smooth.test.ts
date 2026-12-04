/* Item K measurement: one host + one client over a simulated jittery, lossy link (ms clock).
   Link: 60 ms base one-way + 0..120 ms random jitter (packets can arrive out of order), 10 % loss on the fast channel.
   We compare the old client buffer (snapshots timed by arrival, no extrapolation) with the new one (timed by the
   host tick with an averaged clock offset, brief extrapolation when late). Measured on the client's 60 fps frames:
   - remote error: distance between where a zombie / the other player is drawn and where it truly was at the
     shown host time (now - mean latency - 100 ms)
   - jerk: change of on-screen velocity between frames (what reads as stutter), and frames where a moving thing froze
   - local correction: how far the client's predicted player is pulled on each snapshot (prediction + reconciliation)
   - bandwidth: bytes/s host -> client */
import { it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { kenoMap } from '../src/sim/maps';
import { makeCmd } from '../src/sim/cmd';
import { EMPTY_CMD } from '../src/sim/types';
import { writeWorld } from '../src/net/snapshot';
import { NetHost, NetClient, Link, remotePos, INTERP_MS } from '../src/net/session';

function measure(smooth: boolean, seconds = 40) {
  let seed = 99; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const BASE = 60, JIT = 120, LOSS = 0.1;
  let now = 0; const q: { at: number; fn: () => void }[] = [];
  const send = (fn: () => void, fast: boolean) => { if (fast && rnd() < LOSS) return; q.push({ at: now + BASE + rnd() * JIT, fn }); };
  const host = new NetHost('ABCDE', 'Host');
  let client!: NetClient;
  const toClient: Link = { id: 'c', sendRel: m => { const s = JSON.stringify(m); send(() => client.handle(JSON.parse(s), now), false); }, sendFast: m => { const s = JSON.stringify(m); send(() => client.handle(JSON.parse(s), now), true); }, close: () => {} };
  const toHost: Link = { id: 'h', sendRel: m => { const s = JSON.stringify(m); send(() => host.handle(toClient, JSON.parse(s)), false); }, sendFast: m => { const s = JSON.stringify(m); send(() => host.handle(toClient, JSON.parse(s)), true); }, close: () => {} };
  client = new NetClient(toHost, 'P2'); client.smooth = smooth;
  const level = buildLevel(kenoMap());
  let mirror = null as Sim | null;
  client.onStart = s => { mirror = Sim.create(level, s.seed, s.n); };
  const flush = () => { q.sort((a, b) => a.at - b.at); while (q.length && q[0].at <= now) q.shift()!.fn(); };
  client.hello(); for (let i = 0; i < 40; i++) { now += 10; flush(); }
  host.start(42); for (let i = 0; i < 40; i++) { now += 10; flush(); }
  const sim = Sim.create(level, 42, 2);
  const truth: { t: number; pos: Map<string, [number, number]> }[] = [];
  const TICK = 1000 / 30, FRAME = 1000 / 60, t0 = now;
  let nextTick = now, tick = 0;
  const err: number[] = [], jerk: number[] = [], corr: number[] = []; let frozen = 0, movingFrames = 0;
  const lastDraw = new Map<string, { x: number; y: number; vx: number; vy: number }>();
  for (let f = 0; f < seconds * 60; f++) {
    now = t0 + f * FRAME;
    while (nextTick <= now) {
      // host player walks circles and the client player too; zombies chase them
      const a = tick / 45;
      const hostCmd = makeCmd(Math.cos(a) * 0.7, Math.sin(a) * 0.7, a, false, false, false, false);
      const cc = makeCmd(Math.cos(-a) * 0.7, Math.sin(-a) * 0.7, -a, false, false, false, false);
      client.sendInput(cc);
      if (mirror) (mirror as Sim).predictMove((mirror as Sim).world.players[client.me], cc);
      sim.step(host.cmds(hostCmd, 2)); host.afterStep(sim.world);
      const pos = new Map<string, [number, number]>();
      for (const z of sim.world.zombies) pos.set('Z' + z.id, [z.x, z.y]);
      pos.set('p0', [sim.world.players[0].x, sim.world.players[0].y]);
      truth.push({ t: sim.world.tick * TICK, pos }); if (truth.length > 200) truth.shift();
      nextTick += TICK; tick++;
    }
    flush();
    if (!mirror) continue;
    const m: Sim = mirror;
    if (client.fresh) {
      const me = m.world.players[client.me], px = me.x, py = me.y;
      writeWorld(m.world, client.fresh);
      for (const u of client.unacked(client.fresh)) m.predictMove(me, u.c);
      const e = Math.hypot(px - me.x, py - me.y); if (e < 140) corr.push(e);
      client.fresh = null;
    }
    const ip = client.interp(now); if (!ip || f < 120) continue;
    // the host time on screen: mean one-way latency + interp delay behind
    const showT = now - (BASE + JIT / 2) - INTERP_MS - (t0 - 0);
    const tr = truth.find(s => s.t >= showT + 0) || truth[truth.length - 1];
    for (const k of Object.keys(ip.b)) {
      if (k[0] !== 'Z' && k !== 'p0') continue;
      const q2 = remotePos(ip.a[k], ip.b[k], ip.t, k[0] === 'Z' ? 1 : 0, k[0] === 'Z' ? 2 : 1); if (!q2) continue;
      const real = tr.pos.get(k); if (real) err.push(Math.hypot(q2.x - real[0], q2.y - real[1]));
      const L = lastDraw.get(k);
      if (L) {
        const vx = q2.x - L.x, vy = q2.y - L.y;
        const realPrev = truth.length > 3 ? truth[truth.length - 3].pos.get(k) : null, realNow = truth[truth.length - 1].pos.get(k);
        const trulyMoving = realPrev && realNow && Math.hypot(realNow[0] - realPrev[0], realNow[1] - realPrev[1]) > 2;
        if (trulyMoving) { movingFrames++; if (Math.hypot(vx, vy) < 0.05) frozen++; }
        jerk.push(Math.hypot(vx - L.vx, vy - L.vy));
        lastDraw.set(k, { x: q2.x, y: q2.y, vx, vy });
      } else lastDraw.set(k, { x: q2.x, y: q2.y, vx: 0, vy: 0 });
    }
  }
  const st = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return { mean: +(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(2), p95: +(s[Math.floor(s.length * 0.95)] || 0).toFixed(2) }; };
  return { smooth, remoteErr: st(err), jerk: st(jerk), frozenPct: +(100 * frozen / Math.max(1, movingFrames)).toFixed(1), localCorr: st(corr), bytesPerSec: Math.round(host.bytesOut / seconds), skipped: host.skipped, late: client.lateFrames, samples: err.length };
}

it('K: smoother remote motion on a jittery, lossy link, same bandwidth', () => {
  const before = measure(false), after = measure(true);
  console.log('NET-SMOOTH before', JSON.stringify(before));
  console.log('NET-SMOOTH after ', JSON.stringify(after));
  expect(after.samples).toBeGreaterThan(1000);
  expect(after.jerk.mean).toBeLessThan(before.jerk.mean);
  expect(after.frozenPct).toBeLessThanOrEqual(before.frozenPct);
  expect(after.bytesPerSec).toBeLessThan(16000);
}, 120000);
