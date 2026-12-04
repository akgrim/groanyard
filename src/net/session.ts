/* Host-authoritative co-op sessions, independent of the transport (PeerJS in the browser,
   an in-memory loopback in tests).
   - The host runs the only real simulation. Clients send inputs (~30 Hz, unreliable, with the last
     3 inputs repeated so a lost packet costs nothing).
   - The host sends delta snapshots at 15 Hz on the unreliable channel, each against the newest
     snapshot that client has acknowledged; events (shots, hits, buys, banners) go on the reliable channel.
   - Clients predict their own movement and replay unacknowledged inputs on each snapshot; everyone
     else is interpolated ~100 ms in the past. */
import { Cmd, World, SimEvent } from '../sim/types';
import { packCmd, unpackCmd } from '../sim/cmd';
import { EMPTY_CMD } from '../sim/types';
import { isFamilyFriendly } from '../account/names';
import { Flat, Delta, flatten, diff, applyDelta, bytes, newCache } from './snapshot';

export const NET_VERSION = 5;  // 5: characters (crew) in start + snapshots; 4: first spawn at once, 10 s between rounds; 3: BO1 game-flow rules (zones, respawn, health); 2: Cling-tex replaced the frag
export const MAX_PLAYERS = 4;
export const SNAP_EVERY = 2;      // ticks per snapshot (30 Hz sim -> 15 Hz snapshots)
export const INTERP_MS = 100;
/** When snapshots are late, keep remote things moving on their last velocity for at most this long, then hold. */
export const EXTRAP_MS = 100;
/** Send-rate cap per client (bytes/s, token bucket). Normal play is 1.5-7.5 KB/s, so this only bites in floods. */
export const MAX_BPS = 16000;
const TICK_MS = 1000 / 30;

export interface Link {
  id: string;
  sendRel(msg: any): void;
  sendFast(msg: any): void;
  close(): void;
}
export interface Seat { seat: number; /** player index in the sim, -1 until placed */ pi: number; name: string; link: Link | null; queue: { s: number; c: Cmd }[]; last: Cmd; lastSeq: number; acked: number; hist: Map<number, Flat>; sent: number; left: boolean; tokens?: number }
/** A saved player nobody controls right now (online Save and Quit): a joiner can take it over. */
export interface OfferSlot { k: number; name: string; points: number; weapons: string[]; round: number }
export interface MidStart { mapId: string; seed: number; n: number; names: string[]; crews: number[] }
/** O: someone standing in the title-room lobby before the game starts: [seat, name, x, y, angle] */
export type LobbyPos = [number, string, number, number, number];
export interface LobbyInfo { code: string; mapId: string; players: { seat: number; name: string }[]; started: boolean }

const ONE_SHOT: (keyof Cmd)[] = ['reload', 'swap', 'nade', 'clay', 'knife'];

const SAVE_CHUNK = 60000;
export class NetHost {
  seats: (Seat | null)[] = [null, null, null, null];
  started = false; snapSeq = 0; evBuf: SimEvent[] = []; cache = newCache();
  bytesOut = 0; bytesStart = Date.now(); skipped = 0;
  onLobby: (l: LobbyInfo) => void = () => {};
  onPeerLeft: (seat: number, name: string) => void = () => {};
  /** Drop-in: someone said hello while the game runs. Without a handler late joiners are turned away. */
  onJoinMid: ((s: Seat) => void) | null = null;
  /** Drop-in: the joiner picked a saved slot (k >= 0) or a fresh start (-1). */
  onPick: (s: Seat, k: number) => void = () => {};
  /** O: where everyone stands in the title room while the lobby waits */
  lobbyPos = new Map<number, [number, number, number]>();
  /** host's own position; also sends everyone's positions to everyone (call ~10x a second) */
  setLobbyPos(x: number, y: number, a: number) {
    this.lobbyPos.set(0, [x, y, a]);
    if (this.started) return;
    const list = this.lobbyList();
    for (const s of this.seats) if (s && s.link && !s.left) { const msg = { t: 'lps', p: list }; s.link.sendFast(msg); this.bytesOut += bytes(msg); }
  }
  lobbyList(): LobbyPos[] {
    const out: LobbyPos[] = [];
    this.seats.forEach((s, i) => { const q = s && !s.left ? this.lobbyPos.get(i) : null; if (s && q) out.push([i, s.name, Math.round(q[0]), Math.round(q[1]), Math.round(q[2] * 100) / 100]); });
    return out;
  }
  constructor(public code: string, public hostName: string, public mapId = 'keno') {
    this.seats[0] = this.newSeat(0, hostName, null);
  }
  private newSeat(seat: number, name: string, link: Link | null): Seat {
    return { seat, pi: seat === 0 ? 0 : -1, name, link, queue: [], last: { ...EMPTY_CMD }, lastSeq: 0, acked: -1, hist: new Map(), sent: 0, left: false };
  }
  lobby(): LobbyInfo { return { code: this.code, mapId: this.mapId, started: this.started, players: this.seats.filter(Boolean).map(s => ({ seat: s!.seat, name: s!.name })) }; }
  private broadcastLobby() { const l = this.lobby(); for (const s of this.seats) s?.link?.sendRel({ t: 'lobby', l }); this.onLobby(l); }
  setMap(id: string) { this.mapId = id; this.broadcastLobby(); }
  /** A transport connection opened. Wait for hello. */
  addLink(link: Link) { /* nothing until hello */ void link; }
  handle(link: Link, msg: any) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hello') {
      if (msg.v !== NET_VERSION) { link.sendRel({ t: 'reject', why: 'Different game version. Reload the page.' }); return; }
      if (this.started && !this.onJoinMid) { link.sendRel({ t: 'reject', why: 'That game already started.' }); return; }
      // a seat whose player left mid-game can be reused by a new joiner
      let free = this.seats.findIndex(s => !s);
      if (free < 0 && this.started) free = this.seats.findIndex((s, i) => i > 0 && !!s && s.left);
      const live = this.seats.filter(s => s && !s.left).length;
      if (free < 0 || live >= MAX_PLAYERS) { link.sendRel({ t: 'reject', why: 'That room is full (4 players).' }); return; }
      const name = cleanName(msg.name) || 'Player ' + (free + 1);
      const seat = this.seats[free] = this.newSeat(free, name, link);
      link.sendRel({ t: 'welcome', seat: free, code: this.code, mid: this.started });
      if (this.started) this.onJoinMid!(seat); else this.broadcastLobby();
      return;
    }
    const seat = this.seats.find(s => s?.link === link); if (!seat) return;
    if (msg.t === 'lp') { if (!this.started && [msg.x, msg.y, msg.a].every(v => typeof v === 'number' && Number.isFinite(v))) this.lobbyPos.set(seat.seat, [msg.x, msg.y, msg.a]); return; }
    if (msg.t === 'pick') { if (seat.pi < 0) this.onPick(seat, typeof msg.k === 'number' ? msg.k : -1); return; }
    if (msg.t === 'in') {
      if (typeof msg.a === 'number' && msg.a > seat.acked && seat.hist.has(msg.a)) seat.acked = msg.a;
      for (const [s, packed] of msg.c as [number, number[]][]) if (s > seat.lastSeq && !seat.queue.some(q => q.s === s)) seat.queue.push({ s, c: unpackCmd(packed) });
      seat.queue.sort((a, b) => a.s - b.s);
      while (seat.queue.length > 4) seat.queue.shift(); // keep latency bounded if a client runs fast
    } else if (msg.t === 'bye') this.drop(link);
    else if (msg.t === 'saveq') this.onSaveReq();
  }
  drop(link: Link) {
    const i = this.seats.findIndex(s => s?.link === link); if (i <= 0) return;
    const s = this.seats[i]!;
    if (this.started) { s.left = true; s.link = null; this.onPeerLeft(i, s.name); }
    else { this.seats[i] = null; this.lobbyPos.delete(i); this.broadcastLobby(); }
  }
  /** Seats in player-index order (only seats that have a player in the sim). */
  order(): number[] {
    return this.seats.map((s, i) => (s && s.pi >= 0 ? i : -1)).filter(i => i >= 0).sort((a, b) => this.seats[a]!.pi - this.seats[b]!.pi);
  }
  /** Drop-in: offer the joiner the saved players nobody controls. */
  offer(s: Seat, slots: OfferSlot[]) { s.link?.sendRel({ t: 'offer', slots }); }
  /** Drop-in: the joiner now controls player `pi`; send them the game. */
  admit(s: Seat, pi: number, g: MidStart) {
    s.pi = pi; s.acked = -1; s.hist.clear(); s.queue = []; s.lastSeq = 0; s.last = { ...EMPTY_CMD };
    s.link?.sendRel({ t: 'start', mapId: g.mapId, seed: g.seed, n: g.n, me: pi, names: g.names, crews: g.crews, mid: true });
  }
  /** Keep the room's player list in step with the sim (names / characters can change on drop-in). */
  refuse(s: Seat, why: string) { s.link?.sendRel({ t: 'reject', why }); this.seats[s.seat] = null; }
  /** Character per player index: distinct, random (Dec 3, Artur). */
  crews: number[] = [];
  start(seed: number, rand: () => number = Math.random) {
    this.started = true;
    const order = this.seats.map((s, i) => (s ? i : -1)).filter(i => i >= 0); // lobby: players packed in seat order
    order.forEach((seatIdx, pi) => { this.seats[seatIdx]!.pi = pi; });
    const pool = [0, 1, 2, 3];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    this.crews = order.map((_, pi) => pool[pi % 4]);
    order.forEach((seatIdx, pi) => { this.seats[seatIdx]!.pi = pi; });
    const names = order.map(i => this.seats[i]!.name);
    order.forEach((seatIdx, pi) => this.seats[seatIdx]?.link?.sendRel({ t: 'start', mapId: this.mapId, seed, n: order.length, me: pi, names, crews: this.crews }));
    return { order, names, crews: this.crews };
  }
  /** Commands for one tick, in player order. Player 0 is the host's own input. */
  cmds(hostCmd: Cmd, n?: number): Cmd[] {
    const count = n ?? Math.max(1, ...this.seats.map(s => (s && s.pi >= 0 ? s.pi + 1 : 0)));
    const out: Cmd[] = Array.from({ length: count }, () => EMPTY_CMD);
    out[0] = hostCmd;
    for (const s of this.seats) {
      if (!s || s.pi <= 0 || s.pi >= count) continue;
      if (s.left) continue;
      const next = s.queue.shift();
      if (next) { s.lastSeq = next.s; s.last = next.c; out[s.pi] = next.c; continue; }
      const held = { ...s.last }; for (const k of ONE_SHOT) (held as any)[k] = 0; out[s.pi] = held;
    }
    return out;
  }
  /** Call after every sim step. */
  afterStep(w: World) {
    for (const e of w.events) this.evBuf.push(e);
    if (w.tick % SNAP_EVERY !== 0 && w.mode === 'play') return;
    const flat = flatten(w, this.cache);
    const order = this.order();
    flat.ack = [];
    for (const i of order) flat.ack[this.seats[i]!.pi] = this.seats[i]!.lastSeq;
    const seq = ++this.snapSeq;
    const evs = this.evBuf.length ? this.evBuf.splice(0) : null;
    for (const seatIdx of order) {
      const s = this.seats[seatIdx]!; if (!s.link || s.left || s.pi <= 0) continue;
      // send-rate cap: a token bucket refilled at MAX_BPS (one snapshot every SNAP_EVERY ticks). Over budget = skip this
      // snapshot; the next one is a delta against what the client acknowledged, so nothing is lost but freshness.
      s.tokens = Math.min(MAX_BPS, (s.tokens ?? MAX_BPS) + MAX_BPS * SNAP_EVERY / 30); // up to 1 s of burst
      if (s.tokens < 0) { this.skipped++; continue; }
      const base = s.acked >= 0 ? s.hist.get(s.acked) || null : null;
      const d = diff(base, flat, seq, base ? s.acked : -1);
      s.hist.set(seq, flat);
      for (const k of s.hist.keys()) if (k < seq - 40) s.hist.delete(k);
      const msg = { t: 'snap', d };
      s.link.sendFast(msg);
      const n = bytes(msg); s.sent += n; this.bytesOut += n; s.tokens -= n;
      if (evs) { const em = { t: 'ev', s: seq, e: evs }; s.link.sendRel(em); const m = bytes(em); s.sent += m; this.bytesOut += m; }
    }
  }
  /** Average bytes per second sent to each connected client since the game started. */
  bandwidthPerClient(): number {
    const secs = Math.max(1, (Date.now() - this.bytesStart) / 1000), n = Math.max(1, this.order().length - 1);
    return this.bytesOut / secs / n;
  }
  /** AR: `saveFor` gives each seat its own copy of the save (sent in 60 KB chunks: JSON data channels cap message size) */
  endAll(why: string, saveFor?: (seat: Seat) => unknown) {
    for (const s of this.seats) {
      if (!s?.link) continue;
      const sv = saveFor && !s.left ? saveFor(s) : null;
      if (sv) { const str = JSON.stringify(sv), n = Math.ceil(str.length / SAVE_CHUNK); for (let i = 0; i < n; i++) s.link.sendRel({ t: 'sv', i, n, d: str.slice(i * SAVE_CHUNK, (i + 1) * SAVE_CHUNK) }); }
      s.link.sendRel({ t: 'end', why });
    }
  }
  /** AR: a client pressed Save and Quit: the host saves the game for everyone */
  onSaveReq: () => void = () => {};
}

export class NetClient {
  seat = -1; me = 0; code = '';
  inSeq = 0; pending: { s: number; c: Cmd }[] = [];
  hist = new Map<number, Flat>(); lastSnap = -1;
  buf: { at: number; st: number; f: Flat }[] = []; fresh: Flat | null = null;
  /** Smoothing (Dec 3, item K): time snapshots by the host's tick, not by when they arrived, so network jitter
   *  doesn't become motion jitter; extrapolate briefly when late. false = the old arrival-time buffer (for measuring). */
  smooth = true;
  /** local clock minus host clock (ms), averaged; render time = now - off - INTERP_MS in host time */
  off = NaN; lateFrames = 0; extrapFrames = 0;
  evQueue: SimEvent[][] = [];
  bytesIn = 0; t0 = Date.now();
  onWelcome: (seat: number, code: string) => void = () => {};
  onLobby: (l: LobbyInfo) => void = () => {};
  onStart: (s: { mapId: string; seed: number; n: number; me: number; names: string[]; crews?: number[]; mid?: boolean }) => void = () => {};
  onReject: (why: string) => void = () => {};
  /** Drop-in into a saved online game: pick a saved player (k) or -1 for a fresh start. */
  onOffer: (slots: OfferSlot[]) => void = () => {};
  mid = false;
  pick(k: number) { this.link.sendRel({ t: 'pick', k }); }
  /** O: everyone in the title-room lobby (from the host), and our own position for them */
  lobbyPeers: LobbyPos[] = []; inLobby = false;
  sendLobbyPos(x: number, y: number, a: number) { this.link.sendFast({ t: 'lp', x: Math.round(x), y: Math.round(y), a: Math.round(a * 100) / 100 }); }
  onEnd: (why: string, save?: unknown) => void = () => {};
  private svParts: string[] = [];
  /** AR: ask the host to Save and Quit for everyone */
  requestSave() { this.link.sendRel({ t: 'saveq' }); }
  constructor(public link: Link, public name: string) {}
  hello() { this.link.sendRel({ t: 'hello', v: NET_VERSION, name: this.name }); }
  handle(msg: any, now = performance.now()) {
    if (!msg) return;
    this.bytesIn += bytes(msg);
    switch (msg.t) {
      case 'welcome': this.seat = msg.seat; this.code = msg.code; this.mid = !!msg.mid; this.inLobby = !msg.mid; this.onWelcome(msg.seat, msg.code); break;
      case 'offer': this.onOffer(Array.isArray(msg.slots) ? msg.slots : []); break;
      case 'reject': this.onReject(msg.why); break;
      case 'lobby': this.onLobby(msg.l); break;
      case 'lps': if (Array.isArray(msg.p)) this.lobbyPeers = msg.p; break;
      case 'start': this.inLobby = false; this.lobbyPeers = []; this.me = msg.me; this.hist.clear(); this.lastSnap = -1; this.buf = []; this.onStart(msg); break;
      case 'sv': if (typeof msg.d === 'string' && msg.i >= 0 && msg.i < 400) { this.svParts[msg.i] = msg.d; } break;
      case 'end': { let sv: unknown; try { if (this.svParts.length) sv = JSON.parse(this.svParts.join('')); } catch { /* partial */ } this.svParts = []; this.onEnd(msg.why, sv); break; }
      case 'ev': this.evQueue.push(msg.e); break;
      case 'snap': {
        const d: Delta = msg.d;
        if (d.s <= this.lastSnap) return;                 // stale / reordered
        const base = d.b >= 0 ? this.hist.get(d.b) : null;
        if (d.b >= 0 && !base) return;                    // baseline lost: our acks will make the host send full
        const f = applyDelta(base || null, d);
        this.hist.set(d.s, f); this.lastSnap = d.s;
        for (const k of this.hist.keys()) if (k < d.s - 40) this.hist.delete(k);
        const st = (Array.isArray(f.g) ? f.g[0] : d.s * 2) * TICK_MS, o = now - st;
        // average the clock offset (slowly, so jitter averages out); re-sync at once after a big jump (start, tab sleep)
        this.off = !Number.isFinite(this.off) || Math.abs(o - this.off) > 600 ? o : this.off + (o - this.off) * 0.05;
        this.buf.push({ at: now, st, f }); while (this.buf.length > 20) this.buf.shift();
        this.fresh = f;
        break;
      }
    }
  }
  sendInput(cmd: Cmd) {
    const s = ++this.inSeq;
    this.pending.push({ s, c: cmd });
    if (this.pending.length > 90) this.pending.shift();
    const last = this.pending.slice(-3).map(p => [p.s, packCmd(p.c)]);
    this.link.sendFast({ t: 'in', a: this.lastSnap, c: last });
  }
  /** Inputs the host has not processed yet (for prediction replay). */
  unacked(f: Flat): { s: number; c: Cmd }[] {
    const ack = (f.ack && f.ack[this.me]) || 0;
    this.pending = this.pending.filter(p => p.s > ack);
    return this.pending;
  }
  /** Two snapshots that bracket the render time, and the blend between them. */
  interp(now: number): { a: Flat; b: Flat; t: number } | null {
    if (!this.buf.length) return null;
    if (this.smooth && Number.isFinite(this.off)) {
      const rt = now - this.off - INTERP_MS, n = this.buf.length;
      for (let i = n - 1; i > 0; i--) {
        const A = this.buf[i - 1], B = this.buf[i];
        if (A.st <= rt) {
          const span = Math.max(1, B.st - A.st);
          if (rt <= B.st) return { a: A.f, b: B.f, t: (rt - A.st) / span };
          // late: the newest snapshot is older than the render time. Extrapolate a little, then hold.
          this.lateFrames++; if (rt - B.st <= EXTRAP_MS) this.extrapFrames++;
          return { a: A.f, b: B.f, t: 1 + Math.min(rt - B.st, EXTRAP_MS) / span };
        }
      }
      const f = this.buf[0].f; return { a: f, b: f, t: 0 };
    }
    const rt = now - INTERP_MS;
    for (let i = this.buf.length - 1; i > 0; i--) {
      const A = this.buf[i - 1], B = this.buf[i];
      if (A.at <= rt) return { a: A.f, b: B.f, t: Math.max(0, Math.min(1, (rt - A.at) / Math.max(1, B.at - A.at))) };
    }
    const f = this.buf[0].f; return { a: f, b: f, t: 0 };
  }
  bandwidthIn(): number { return this.bytesIn / Math.max(1, (Date.now() - this.t0) / 1000); }
  leave() { try { this.link.sendRel({ t: 'bye' }); } catch { /* closed */ } this.link.close(); }
}

export function cleanName(n: unknown): string {
  if (typeof n !== 'string') return '';
  const s = n.replace(/[^\w \-.']/g, '').trim().slice(0, 16);
  return isFamilyFriendly(s) ? s : '';
}

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeRoomCode(rand: () => number = Math.random): string {
  let s = ''; for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)]; return s;
}
export function normCode(s: string) { return s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }

/** Remote position between two snapshot entries (index ix/iy into the entry arrays). t in 0..1 blends, t > 1
 *  extrapolates on the last velocity. A teleport-sized jump (respawn, window entry, floor change) is never blended. */
export function remotePos(A: any[] | undefined, B: any[] | undefined, t: number, ix: number, iy: number): { x: number; y: number } | null {
  if (A && B) {
    const ax = A[ix], ay = A[iy], bx = B[ix], by = B[iy];
    if (Math.hypot(bx - ax, by - ay) > 150) return t < 0.5 ? { x: ax, y: ay } : { x: bx, y: by };
    return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
  }
  if (B && t >= 0.5) return { x: B[ix], y: B[iy] };
  if (A) return { x: A[ix], y: A[iy] };
  return null;
}
