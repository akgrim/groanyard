/* The Online co-op panel on the menu TV: quick match, host, join by code, the lobby, and errors. */
import { BUILTIN_MAPS } from '../sim';
import type { NetInit } from './GameScene';
import type { HostHandle, ClientHandle } from '../net/peer';
import type { LobbyInfo, OfferSlot } from '../net/session';
import { Voice, peerWire, localWire, busWire, opusSdp, VOICE_KBPS } from '../net/voice';

const $ = (id: string) => document.getElementById(id)!;
type Handle = { kind: 'host'; h: HostHandle } | { kind: 'client'; c: ClientHandle };

export interface OnlineHooks {
  name(): string;
  startGame(mapId: string, seed: number, net: NetInit): void;
  /** The session ended while a game was running (host left, connection lost). */
  ended(why: string): void;
  /** AR: the host saved the online game and sent us our copy */
  gotSave(save: unknown): void;
  /** AR: a player asked the host to Save and Quit */
  saveReq(): void;
  peerLeft(seat: number, name: string): void;
  /** A solo game's background room got its first joiner: turn the running game into the host. */
  promote(net: NetInit): void;
}

let cur: Handle | null = null, busy = false, inGame = false;
let voice: Voice | null = null;
/** Push-to-talk for the current room (null when offline). */
export function currentVoice() { return voice; }
export const voiceHooks = { changed: () => {}, ready: (_v: Voice) => {} };
let hooks: OnlineHooks;

const net = () => import('../net/peer');

function status(msg: string, err = false) { const s = $('on-status'); s.textContent = msg; s.classList.toggle('err', err); }
function view(lobby: boolean) { $('on-idle').classList.toggle('hidden', lobby); $('on-lobby').classList.toggle('hidden', !lobby); }

function renderLobby(l: LobbyInfo, mySeat: number, isHost: boolean) {
  view(true);
  $('on-roomcode').textContent = l.code;
  const ul = $('on-players'); ul.textContent = '';
  for (const p of l.players) {
    const li = document.createElement('li');
    li.textContent = `${p.seat === 0 ? '★ ' : ''}${p.name}${p.seat === mySeat ? ' (you)' : ''}`;
    if (p.seat === mySeat) li.className = 'me';
    ul.appendChild(li);
  }
  const sel = $('on-map') as HTMLSelectElement;
  sel.disabled = !isHost; sel.value = l.mapId;
  $('on-start').classList.toggle('hidden', !isHost);
  $('on-wait').classList.toggle('hidden', isHost);
  status(isHost ? (l.players.length < 2 ? 'Share the code. You can also start alone.' : `${l.players.length} players ready.`) : '');
}

function startVoice(hd: Handle) {
  try {
    const local = /[?&]net=local/.test(location.search);
    const code = hd.kind === 'host' ? hd.h.host.code : hd.c.client.code;
    const me = hd.kind === 'host' ? hd.h.me : hd.c.me;
    const targets = hd.kind === 'host' ? () => hd.h.peers() : () => [hd.c.hostId];
    const wire = local ? (/[?&]voicewire=bus/.test(location.search) ? busWire(me, targets) : localWire(code, me, targets)) : peerWire(hd.kind === 'host' ? hd.h.peer : hd.c.peer, targets);
    voice = new Voice(wire, hd.kind, hooks.name());
    voice.onChange = () => voiceHooks.changed();
    voiceHooks.ready(voice);
  } catch (e) { console.info('[voice] off:', e); voice = null; }
}

function attach(hd: Handle) {
  cur = hd;
  startVoice(hd);
  if (hd.kind === 'host') {
    const host = hd.h.host;
    host.onLobby = l => { renderLobby(l, 0, true); voice?.relayToNew(); };
    host.onPeerLeft = (seat, name) => hooks.peerLeft(seat, name);
    host.onSaveReq = () => hooks.saveReq();
    renderLobby(host.lobby(), 0, true);
  } else {
    const c = hd.c.client;
    c.onLobby = l => renderLobby(l, c.seat, false);
    c.onStart = s => { inGame = true; hooks.startGame(s.mapId, s.seed, { role: 'client', client: c, n: s.n, me: s.me, names: s.names, code: c.code, crews: s.crews }); };
    c.onEnd = (why, sv) => { if (sv) hooks.gotSave(sv); const was = inGame; leave(); if (was) hooks.ended(why); else status(why, true); };
    c.onOffer = slots => renderOffer(c, slots);
    renderLobby({ code: c.code, mapId: 'keno', players: [], started: false }, c.seat, false);
    status(c.mid ? 'Joining a game in progress…' : 'Joined. Waiting for the player list…');
  }
}

/** Joining a saved online game: take over an absent player's loadout and points, or start fresh. */
function renderOffer(c: { pick(k: number): void }, slots: OfferSlot[]) {
  const s = $('on-status'); s.classList.remove('err'); s.textContent = '';
  const h = document.createElement('div'); h.className = 'offer';
  const t = document.createElement('p'); t.textContent = `This is a saved game (round ${slots[0]?.round ?? '?'}). Take over a player who isn't here, or join fresh:`; h.appendChild(t);
  for (const o of slots) {
    const b = document.createElement('button'); b.className = 'tvbtn offer-take';
    b.innerHTML = ''; b.textContent = `Take over ${o.name}`;
    const sm = document.createElement('small'); sm.textContent = `${o.points.toLocaleString()} pts · ${o.weapons.join(', ')}`; b.appendChild(sm);
    b.onclick = () => { c.pick(o.k); s.textContent = 'Joining…'; };
    h.appendChild(b);
  }
  const f = document.createElement('button'); f.className = 'tvbtn offer-fresh'; f.textContent = 'Join fresh';
  f.onclick = () => { c.pick(-1); s.textContent = 'Joining…'; };
  h.appendChild(f); s.appendChild(h);
  (window as any).__gyOffer = slots;
}

/** Every game is online (Dec 3, Artur): a solo game quietly claims a Quick Play id. Nothing changes until someone joins. */
export async function autoOnline(game: { mapId: string; seed: number }): Promise<boolean> {
  if (busy || cur) return false;
  busy = true;
  try {
    const n = await net();
    const h = await n.hostQuick(hooks.name());
    if (cur) { h.close(); return false; }
    const host = h.host; host.started = true; host.mapId = game.mapId;
    cur = { kind: 'host', h };
    host.onPeerLeft = (seat, name) => hooks.peerLeft(seat, name);
    const first = (seat: import('../net/session').Seat) => {
      if (!voice) startVoice(cur!);
      inGame = true;
      hooks.promote({ role: 'host', host, n: 1, me: 0, names: [hooks.name()], code: host.code, crews: [] });
      if (host.onJoinMid && host.onJoinMid !== first) host.onJoinMid(seat); // the game installed its own handler
      else host.refuse(seat, 'That game just ended.');
    };
    host.onJoinMid = first;
    return true;
  } catch (e) { console.info('[net] auto-online off:', (e as Error).message); return false; }
  finally { busy = false; }
}
/** O: the title-room lobby link while a room waits to start (null in a game or offline) */
export interface LobbyNet { seat: number; send(x: number, y: number, a: number): void; peers(): import('../net/session').LobbyPos[] }
export function lobbyNet(): LobbyNet | null {
  if (!cur || inGame) return null;
  if (cur.kind === 'host') { const h = cur.h.host; if (h.started) return null; return { seat: 0, send: (x, y, a) => h.setLobbyPos(x, y, a), peers: () => h.lobbyList().filter(q => q[0] !== 0) }; }
  const c = cur.c.client; if (c.seat < 0 || !c.inLobby) return null;
  return { seat: c.seat, send: (x, y, a) => c.sendLobbyPos(x, y, a), peers: () => c.lobbyPeers.filter(q => q[0] !== c.seat) };
}
export function roomCode() { return cur ? (cur.kind === 'host' ? cur.h.host.code : cur.c.client.code) : ''; }

async function go(fn: () => Promise<Handle>) {
  if (busy || cur) return;
  busy = true; status('Connecting…');
  try { attach(await fn()); }
  catch (e) { status((e as Error).message || "Couldn't connect.", true); view(false); }
  finally { busy = false; }
}

export function leave() {
  inGame = false;
  if (!cur) return;
  try { voice?.close(); } catch { /* audio already gone */ }
  voice = null;
  try { if (cur.kind === 'host') cur.h.close(); else cur.c.close(); } catch { /* already closed */ }
  cur = null; view(false);
}
export function isOnline() { return !!cur; }
export function gameOver() { inGame = false; }

export function initOnline(h: OnlineHooks) {
  hooks = h;
  const sel = $('on-map') as HTMLSelectElement; sel.textContent = '';
  for (const m of BUILTIN_MAPS) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.make().name; sel.appendChild(o); }
  sel.onchange = () => { if (cur?.kind === 'host') cur.h.host.setMap(sel.value); };
  $('on-quick').onclick = () => go(async () => { const n = await net(); const r = await n.quickMatch(hooks.name(), s => status(s)); return r.kind === 'host' ? { kind: 'host', h: r.h } : { kind: 'client', c: r.c }; });
  $('on-host').onclick = () => go(async () => ({ kind: 'host', h: await (await net()).hostRoom(hooks.name()) }));
  const join = () => {
    const code = ($('on-code') as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 5) { status('Type the 5-letter room code first.', true); return; }
    go(async () => ({ kind: 'client', c: await (await net()).joinRoom(code, hooks.name()) }));
  };
  $('on-join').onclick = join;
  ($('on-code') as HTMLInputElement).onkeydown = e => { if (e.key === 'Enter') join(); };
  $('on-leave').onclick = () => { leave(); status('Left the room.'); };
  const back = document.querySelector('#tv-online .tvback') as HTMLElement | null;
  if (back) back.addEventListener('click', () => leave());
  $('on-start').onclick = () => {
    if (cur?.kind !== 'host') return;
    const host = cur.h.host, seed = (Math.random() * 0x7fffffff) | 0;
    const { names, crews } = host.start(seed);
    inGame = true;
    hooks.startGame(host.mapId, seed, { role: 'host', host, n: names.length, me: 0, names, code: host.code, crews });
  };
  (window as any).__gyOnline = { state: () => ({ cur: cur?.kind || null, busy, inGame }), voice: () => voice, opusSdp, VOICE_KBPS };
}
