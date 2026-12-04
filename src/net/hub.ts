/* Transport for the global chat / players-online hub (see hubcore.ts for the design and limits).
   Real players: PeerJS on the free broker (id groanyard-v1-HUB). Tests (?net=local): tabs elect a hub with
   a Web Lock and talk over a BroadcastChannel, through the same HubCore. */
import { HubCore, ChatMsg, HUB_PING_MS, trimLog } from './hubcore';
import { cleanChat, RateBucket } from './chatfilter';
import { PREFIX, IS_LOCAL_NET, openPeer } from './peer';

export interface HubEvents { hist(m: ChatMsg[]): void; msg(m: ChatMsg): void; count(n: number): void; state(s: 'hub' | 'member' | 'connecting' | 'off'): void }
const HUB_ID = PREFIX + 'HUB';

export class Hub {
  core: HubCore | null = null;
  private sendHub: ((m: any) => void) | null = null;
  private bucket = new RateBucket();
  private stopped = false; private retry = 0; private timers: any[] = []; private cleanup: (() => void)[] = [];
  role: 'hub' | 'member' | 'connecting' | 'off' = 'off';
  /** M3: the device's saved log; a tab that becomes the relay starts from it so history survives relay hand-offs */
  seed: () => ChatMsg[] = () => [];
  constructor(public name: () => string, public ev: HubEvents) {}
  private set(r: Hub['role']) { this.role = r; this.ev.state(r); }
  private local(m: any) {
    if (m.t === 'hist') this.ev.hist(Array.isArray(m.m) ? m.m : []);
    else if (m.t === 'msg' && m.m) this.ev.msg(m.m);
    else if (m.t === 'count' && typeof m.n === 'number') this.ev.count(m.n);
  }
  /** '' = sent; otherwise a reason to show */
  say(text: string): string {
    if (!cleanChat(text)) return 'Type something first.';
    if (this.core) return this.core.say(text) ? '' : 'Slow down a little.';
    if (!this.sendHub) return 'Chat is connecting…';
    if (!this.bucket.take()) return 'Slow down a little.';
    this.sendHub({ t: 'say', x: text }); return '';
  }
  rename() { this.sendHub?.({ t: 'hi', name: this.name() }); if (this.core) this.core.selfName = this.name(); }
  start() { this.stopped = false; this.set('connecting'); (IS_LOCAL_NET ? this.startLocal() : this.startPeer()).catch(() => this.again()); }
  stop() { this.stopped = true; this.teardown(); this.set('off'); }
  private teardown() { for (const t of this.timers) clearInterval(t); this.timers = []; for (const c of this.cleanup.splice(0)) { try { c(); } catch { /* */ } } this.core = null; this.sendHub = null; }
  private again() { this.teardown(); if (this.stopped) return; this.set('connecting'); const ms = Math.min(60000, 1000 + Math.random() * 3000 + this.retry++ * 2000); this.timers.push(setTimeout(() => this.start(), ms)); }
  private becomeHub(): HubCore {
    const core = this.core = new HubCore(this.name(), m => this.local(m)); this.retry = 0;
    core.hist = trimLog(this.seed().slice());
    this.set('hub'); this.timers.push(setInterval(() => core.sweep(), 10000)); this.local({ t: 'hist', m: core.hist }); core.broadcastCount();
    return core;
  }
  private asMember(send: (m: any) => void) {
    this.sendHub = send; this.retry = 0; this.set('member'); send({ t: 'hi', name: this.name() });
    this.timers.push(setInterval(() => send({ t: 'ping' }), HUB_PING_MS));
  }
  private async startPeer() {
    try {
      const peer = await openPeer(HUB_ID); this.cleanup.push(() => peer.destroy());
      const core = this.becomeHub();
      peer.on('connection', conn => {
        conn.on('open', () => core.join(conn.peer, m => { if (conn.open) conn.send(m); }));
        conn.on('data', d => core.handle(conn.peer, d));
        const gone = () => core.leave(conn.peer); conn.on('close', gone); conn.on('error', gone);
      });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* existing links keep working */ } });
      return;
    } catch (e) { if ((e as Error).message !== 'unavailable-id') throw e; }
    const peer = await openPeer(); this.cleanup.push(() => peer.destroy());
    const conn = peer.connect(HUB_ID, { label: 'hub', reliable: true, serialization: 'json' });
    const t = setTimeout(() => this.again(), 12000); this.timers.push(t);
    conn.on('open', () => { clearTimeout(t); this.asMember(m => { if (conn.open) conn.send(m); }); });
    conn.on('data', (d: any) => { if (d?.t === 'full') { this.set('off'); this.teardown(); return; } this.local(d); });
    conn.on('close', () => this.again());
    peer.on('error', () => this.again());
  }
  private gen = 0;
  private async startLocal() {
    const gen = ++this.gen, me = 'm' + Math.random().toString(36).slice(2), lockName = 'gy-hub';
    const hubMode = async () => {
      const ch = new BroadcastChannel(HUB_ID); let release: () => void = () => {};
      const held = new Promise<void>(r => { release = r; }); this.cleanup.push(() => { release(); ch.close(); });
      const core = this.becomeHub();
      ch.onmessage = e => { const { from, to, m } = e.data || {}; if (to !== 'hub') return; if (m?.t === 'join') core.join(from, x => ch.postMessage({ to: from, m: x })); else if (m?.t === 'bye') core.leave(from); else core.handle(from, m); };
      ch.postMessage({ to: '*', m: { t: 'newhub' } });
      await held;
    };
    const memberMode = () => {
      const ch = new BroadcastChannel(HUB_ID); this.cleanup.push(() => ch.close());
      const send = (m: any) => ch.postMessage({ from: me, to: 'hub', m });
      ch.onmessage = e => { const { to, m } = e.data || {}; if (to === '*' && m?.t === 'newhub') { send({ t: 'join' }); send({ t: 'hi', name: this.name() }); return; } if (to === me) this.local(m); };
      this.cleanup.push(() => send({ t: 'bye' }));
      send({ t: 'join' }); this.asMember(send);
      // take over when the hub tab goes away
      navigator.locks.request(lockName, async () => { if (this.stopped || gen !== this.gen || this.role !== 'member') return; this.teardown(); await hubMode(); });
    };
    navigator.locks.request(lockName, { ifAvailable: true }, async l => { if (l) await hubMode(); else memberMode(); });
  }
}
