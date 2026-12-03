/* PeerJS transport. $0: the free public PeerJS broker only introduces the two browsers; game data
   then flows directly peer-to-peer over WebRTC using free public STUN. There is no TURN relay, so a
   few strict networks (some mobile carriers, corporate wifi) can't connect: we say so plainly. */
import type { DataConnection } from 'peerjs';
import { Link, NetHost, NetClient, makeRoomCode, normCode } from './session';

export const ICE: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' }
];
export const PREFIX = 'groanyard-v1-';
export const IS_LOCAL_NET = typeof location !== 'undefined' && /[?&]net=local/.test(location.search);
export const QUICK_ROOMS = 6;
export const CONNECT_FAIL = "Couldn't connect. The other player may be behind a strict network (school, office or some mobile data). Try Wi-Fi, or host your own room and share the code.";

type PeerT = import('peerjs').Peer;
let PeerCtor: typeof import('peerjs').Peer | null = null;
async function loadPeer() { if (!PeerCtor) PeerCtor = (await import('peerjs')).Peer; return PeerCtor; }

function openPeer(id?: string): Promise<PeerT> {
  return loadPeer().then(P => new Promise<PeerT>((res, rej) => {
    const peer = id ? new P(id, { config: { iceServers: ICE }, debug: 0 }) : new P({ config: { iceServers: ICE }, debug: 0 });
    const t = setTimeout(() => { peer.destroy(); rej(new Error('broker-timeout')); }, 9000);
    peer.once('open', () => { clearTimeout(t); res(peer); });
    peer.once('error', (e: any) => { clearTimeout(t); peer.destroy(); rej(new Error(e?.type || 'peer-error')); });
  }));
}

function makeLink(rel: DataConnection, fast: () => DataConnection | null): Link {
  return {
    id: rel.peer,
    sendRel: m => { if (rel.open) rel.send(m); },
    sendFast: m => { const f = fast(); if (f && f.open) f.send(m); else if (rel.open) rel.send(m); },
    close: () => { try { fast()?.close(); } catch { /* */ } try { rel.close(); } catch { /* */ } }
  };
}

/* Same-browser transport for automated tests (?net=local): tabs talk over a BroadcastChannel.
   Real players always use PeerJS. */
const LOCAL = typeof location !== 'undefined' && /[?&]net=local/.test(location.search);
function localHost(c: string, name: string): HostHandle {
  const ch = new BroadcastChannel(PREFIX + c), host = new NetHost(c, name), links = new Map<string, Link>();
  ch.onmessage = e => {
    const { from, to, m } = e.data || {}; if (to !== 'host') return;
    let l = links.get(from);
    if (!l) { l = { id: from, sendRel: x => ch.postMessage({ from: 'host', to: from, m: x }), sendFast: x => ch.postMessage({ from: 'host', to: from, m: x }), close: () => {} }; links.set(from, l); }
    host.handle(l, m);
  };
  return { host, peer: null as unknown as PeerT, me: 'host', hostId: 'host', peers: () => [...links.keys()], close: () => { host.endAll('The host closed the room.'); setTimeout(() => ch.close(), 200); } };
}
function localJoin(code: string, name: string, timeoutMs: number): Promise<ClientHandle> {
  const ch = new BroadcastChannel(PREFIX + normCode(code)), me = 'c' + Array.from(crypto.getRandomValues(new Uint32Array(2)), n => n.toString(36)).join('');
  const link: Link = { id: 'host', sendRel: m => ch.postMessage({ from: me, to: 'host', m }), sendFast: m => ch.postMessage({ from: me, to: 'host', m }), close: () => ch.close() };
  const client = new NetClient(link, name);
  ch.onmessage = e => { if (e.data?.to === me) client.handle(e.data.m); };
  return new Promise((res, rej) => {
    const t = setTimeout(() => { ch.close(); rej(new Error('No room with that code. Check the code and try again.')); }, timeoutMs);
    client.onWelcome = () => { clearTimeout(t); res({ client, peer: null as unknown as PeerT, me, hostId: 'host', close: () => client.leave() }); };
    client.onReject = why => { clearTimeout(t); ch.close(); rej(new Error(why)); };
    client.hello();
  });
}

/** `me` / `hostId` / `peers()` are for voice chat: who to call (separate media connections). */
export interface HostHandle { host: NetHost; peer: PeerT; me: string; hostId: string; peers(): string[]; close(): void }
export async function hostRoom(name: string, code?: string): Promise<HostHandle> {
  const c = code || makeRoomCode();
  if (LOCAL) return localHost(c, name);
  const peer = await openPeer(PREFIX + c);
  const host = new NetHost(c, name);
  const fasts = new Map<string, DataConnection>();
  const links = new Map<string, Link>();
  peer.on('connection', conn => {
    if (conn.label === 'fast') { fasts.set(conn.peer, conn); conn.on('data', d => { const l = links.get(conn.peer); if (l) host.handle(l, d); }); return; }
    const link = makeLink(conn, () => fasts.get(conn.peer) || null);
    conn.on('open', () => { links.set(conn.peer, link); host.addLink(link); });
    conn.on('data', d => host.handle(link, d));
    const gone = () => { if (links.delete(conn.peer)) host.drop(link); fasts.delete(conn.peer); };
    conn.on('close', gone); conn.on('error', gone);
  });
  peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* broker gone; existing links keep working */ } });
  return { host, peer, me: peer.id, hostId: peer.id, peers: () => [...links.keys()], close: () => { host.endAll('The host closed the room.'); setTimeout(() => peer.destroy(), 300); } };
}

export interface ClientHandle { client: NetClient; peer: PeerT; me: string; hostId: string; close(): void }
/** Connect to a room. Resolves once the host says welcome; rejects with a readable message. */
export async function joinRoom(code: string, name: string, timeoutMs = 9000): Promise<ClientHandle> {
  if (LOCAL) return localJoin(code, name, Math.min(timeoutMs, 2500));
  const peer = await openPeer();
  const target = PREFIX + normCode(code);
  return new Promise<ClientHandle>((res, rej) => {
    let done = false;
    const fail = (why: string, dbg = '') => { console.info('[net] join failed:', dbg || why); if (done) return; done = true; clearTimeout(t); peer.destroy(); rej(new Error(why)); };
    const t = setTimeout(() => fail(CONNECT_FAIL, 'timeout ice=' + (rel as any).peerConnection?.iceConnectionState), timeoutMs);
    peer.on('error', (e: any) => fail(e?.type === 'peer-unavailable' ? 'No room with that code. Check the code and try again.' : CONNECT_FAIL, 'peer error ' + e?.type));
    const rel = peer.connect(target, { label: 'rel', reliable: true, serialization: 'json' });
    let fast: DataConnection | null = null;
    const link = makeLink(rel, () => fast);
    const client = new NetClient(link, name);
    rel.on('data', d => client.handle(d));
    rel.on('open', () => {
      fast = peer.connect(target, { label: 'fast', reliable: false, serialization: 'json' });
      fast.on('data', d => client.handle(d));
      client.hello();
    });
    rel.on('close', () => { if (!done) fail(CONNECT_FAIL, 'closed before welcome'); else client.onEnd('Lost the connection to the host.'); });
    client.onWelcome = () => { if (done) return; done = true; clearTimeout(t); res({ client, peer, me: peer.id, hostId: target, close: () => { client.leave(); setTimeout(() => peer.destroy(), 300); } }); };
    client.onReject = why => fail(why);
  });
}

/** Quick match: join the first open public room; if none will take us, host one. */
export async function quickMatch(name: string, status: (s: string) => void): Promise<{ kind: 'host'; h: HostHandle } | { kind: 'client'; c: ClientHandle }> {
  for (let i = 1; i <= QUICK_ROOMS; i++) {
    status(`Looking for a game… (${i}/${QUICK_ROOMS})`);
    try { const c = await joinRoom('QUICK' + i, name, 6000); return { kind: 'client', c }; } catch { /* empty, full, started or unreachable */ }
  }
  for (let i = 1; i <= QUICK_ROOMS; i++) {
    status('No open games. Starting one…');
    try { const h = await hostRoom(name, 'QUICK' + i); return { kind: 'host', h }; } catch { /* id taken: try next */ }
  }
  throw new Error("Couldn't reach the matchmaking service. Check your internet and try again.");
}
