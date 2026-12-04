import { spatialGain, spatialPan, pickVariant, voiceToDrop, SPATIAL_MIN_GAIN } from './spatial';
import { SLOT_OF_LEGACY, SLOT_BY_ID, clampFreq, Freq, resolveSound } from './soundSlots';
import { allSounds } from './soundStore';
import { gunClass } from './gunClass';
import { stealPlan, shotVariation, STEAL_FADE_MS, ShotVoice } from './voices';
/* Sound loader and playback. Prefers OGG, falls back to MP3, then a tiny live blip
   if a file is missing. Every event ID maps to its own unique sample — nothing is reused. */
let ctx: AudioContext | null = null, master: GainNode | null = null, muted = false;
const buffers = new Map<string, AudioBuffer>();
let ready = false;
let eggSrc: AudioBufferSourceNode | AudioBufferSourceNode & { stop: () => void } | null = null;
let eggEl: HTMLAudioElement | null = null;
let eggPlaying = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.35;
    // one shared bus: a gentle compressor / limiter so overlapping shots, music and zombies cannot clip
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    master.connect(comp); comp.connect(ctx.destination);
    // iOS starts the context suspended until a touch; uploads decoded before that are decoded again once it runs
    ctx.onstatechange = () => { if (ctx?.state === 'running' && needRedecode) { needRedecode = false; reloadCustomSounds().catch(() => {}); } };
  } catch { ctx = null; }
}
export function setMuted(m: boolean) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.35;
  if (eggEl) eggEl.muted = m;
}
export function isMuted() { return muted; }
export function isEggSongPlaying() { return eggPlaying && !muted; }

async function decode(buf: ArrayBuffer): Promise<AudioBuffer | null> {
  if (!ctx) return null;
  const c = ctx, copy = buf.slice(0);
  // promise form (a rejection means the file is bad); only very old Safari lacks it and needs the callback form
  let r: Promise<AudioBuffer> | undefined;
  try { r = c.decodeAudioData(copy) as any; } catch { r = undefined; }
  if (r && typeof (r as any).then === 'function') { try { return await r; } catch { return null; } }
  return new Promise(res => { try { const q: any = c.decodeAudioData(buf.slice(0), b => res(b), () => res(null)); q?.catch?.(() => {}); } catch { res(null); } });
}
/** Can this device decode the file? Used by the admin upload so a bad file is refused instead of silently never playing. */
export async function canDecode(data: ArrayBuffer): Promise<boolean> { initAudio(); return !!(await decode(data)); }
async function fetchBuf(url: string): Promise<AudioBuffer | null> {
  try {
    const r = await fetch(url, { cache: 'force-cache' });
    if (!r.ok) return null;
    return decode(await r.arrayBuffer());
  } catch { return null; }
}

export async function loadSounds(base?: string) {
  initAudio();
  const root = base || ((import.meta as any).env?.BASE_URL || './') + 'assets/sounds/';
  let man: any = { sounds: {} };
  try {
    const r = await fetch(root + 'manifest.json', { cache: 'no-cache' });
    if (r.ok) man = await r.json();
  } catch { /* first run / offline */ }
  const ids = Object.keys(man.sounds || {});
  await Promise.all(ids.map(async id => {
    const file = man.sounds[id].file || id;
    const buf = (await fetchBuf(root + file + '.ogg')) || (await fetchBuf(root + file + '.mp3'));
    if (buf) buffers.set(id, buf);
  }));
  ready = true;
}

function blip(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.3, slide = 0) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}

function playBuf(id: string, vol = 1) {
  if (!ctx || !master || muted) return false;
  const slot = SLOT_OF_LEGACY.get(id);
  if (slot && customBufs.get(slot)?.length) return !!playSlotBuf(slot, vol);
  const b = buffers.get(id); if (!b) return false;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  g.gain.value = vol;
  s.buffer = b; s.connect(g); g.connect(master); s.start();
  return true;
}

/** Slot for a gun event; a gun that has no slot of its own (custom-map guns) uses its class default. */
function gunSlotFor(gun: string, ev: 'fire' | 'reload' | 'empty') { const id = 'gun_' + gun + '_' + ev; return SLOT_BY_ID.has(id) ? id : 'gunclass_' + gunClass(gun) + '_' + ev; }
function fireId(gun?: string) { return gun ? 'sfx_gun_' + gun + '_fire' : ''; }
function reloadId(gun?: string) { return gun ? 'sfx_gun_' + gun + '_reload' : ''; }

const PERK_JINGLE: Record<string, string> = {
  ironhide: 'sfx_perk_ironhide_jingle',
  quickhands: 'sfx_perk_quickhands_jingle',
  rapidpulse: 'sfx_perk_rapidpulse_jingle',
  secondwind: 'sfx_perk_secondwind_jingle'
};
const DROP_PICK: Record<string, string> = {
  fullclip: 'sfx_powerup_fullclip',
  twicenice: 'sfx_powerup_twicenice',
  bigboom: 'sfx_powerup_bigboom',
  onetap: 'sfx_powerup_onetap',
  boardblitz: 'sfx_powerup_boardblitz',
  firesale: 'sfx_powerup_firesale'
};

/** Map a sim / UI event to a unique sound ID, then play that sample (or a tiny fallback blip). */
/* AK: reload sounds are tracked so a knife can cut them off */
let capture: GainNode[] | null = null, reloadGains: GainNode[] = [];
export function stopReload() { if (!ctx) return; const t = ctx.currentTime; for (const g of reloadGains) { try { g.gain.setTargetAtTime(0, t, 0.015); } catch { /* */ } } reloadGains = []; }
export function play(name: string, arg?: string) {
  if (name !== 'reload') { playInner(name, arg); return; }
  capture = []; try { playInner(name, arg); } finally { reloadGains = capture || []; capture = null; }
}
function playInner(name: string, arg?: string) {
  initAudio();
  let id = name;
  switch (name) {
    case 'shot': if (arg && playShot(arg, gunSlotFor(arg, 'fire'))) return; id = fireId(arg) || 'sfx_gun_m1911_fire'; break;
    case 'reload': if (arg && playSlot(gunSlotFor(arg, 'reload'))) return; id = reloadId(arg) || 'sfx_gun_m1911_reload'; break;
    case 'hit': id = arg === 'head' ? 'sfx_zombie_hit_head' : 'sfx_zombie_hit'; break;
    case 'kill': id = arg === 'head' ? 'sfx_zombie_kill_head' : 'sfx_zombie_kill'; break;
    case 'impact': id = 'sfx_bullet_impact_wall'; break;
    case 'knife': id = 'sfx_player_knife'; break;
    case 'hurt': id = 'sfx_player_hurt'; break;
    case 'down': id = 'sfx_player_down'; break;
    case 'revive': id = 'sfx_player_revive'; break;
    case 'tear': id = 'sfx_zombie_tear'; break;
    case 'board': id = 'sfx_window_board'; break;
    case 'door': id = 'sfx_door_open'; break;
    case 'buy': id = arg === 'ammo' ? 'sfx_ammo_buy' : 'sfx_buy'; break;
    case 'deny': id = 'ui_deny'; break;
    case 'round': if (arg !== 'swarm' && playSlot('music_round_start')) return; id = arg === 'swarm' ? 'sfx_dog_round_start' : 'sfx_round_start'; break;
    case 'roundEnd': id = arg === 'swarm' ? 'sfx_dog_round_end' : 'sfx_round_end'; break;
    case 'gameover': id = 'sfx_game_over'; break;
    case 'power': id = 'sfx_power_on'; break;
    case 'perk': id = PERK_JINGLE[arg || ''] || 'sfx_perk_ironhide_jingle'; break;
    case 'pickup': case 'power-up': id = DROP_PICK[arg || ''] || 'sfx_powerup_fullclip'; break;
    case 'drop': id = 'sfx_powerup_spawn'; break;
    case 'boom': id = 'sfx_explode'; break;
    case 'bigboom': id = 'sfx_explode_big'; break;
    case 'groan': {
      const n = 1 + Math.floor(Math.random() * 4);
      id = 'sfx_zombie_groan_' + n; break;
    }
    case 'swipe': id = 'sfx_zombie_attack'; break;
    case 'crate':
      id = arg === 'teddy' ? 'sfx_teddy_laugh' : arg === 'spin' ? 'sfx_box_open' : arg === 'ready' ? 'sfx_box_ready' : arg === 'moved' ? 'sfx_box_move' : 'sfx_box_spin';
      break;
    case 'bench': id = 'sfx_pap_start'; break;
    case 'upgraded': id = 'sfx_pap_done'; break;
    case 'egg': id = arg === 'on' ? 'sfx_egg_activate' : 'sfx_egg_hum'; break;
    case 'eggSong': id = 'sfx_egg_complete'; break;
    case 'click': id = 'ui_click'; break;
    case 'pause': id = 'ui_pause'; break;
    case 'back': id = 'ui_back'; break;
    case 'trap':
      id = arg === 'start' ? 'sfx_trap_start' : arg === 'end' ? 'sfx_trap_end' : arg === 'ready' ? 'sfx_trap_ready' : arg === 'zap_player' ? 'sfx_trap_zap_player' : arg === 'buy' ? 'sfx_trap_buy' : 'sfx_trap_zap';
      break;
    case 'tele':
      id = arg === 'link' ? 'sfx_tele_link' : arg === 'ready' ? 'sfx_tele_ready' : arg === 'return' ? 'sfx_tele_return' : arg === 'cool' ? 'sfx_tele_cool' : arg === 'short' ? 'sfx_tele_short' : arg === 'windup' ? 'sfx_tele_use' : arg === 'intrude' ? 'sfx_tele_use' : 'sfx_tele_use';
      break;
    case 'nade':
      id = arg === 'pin' ? 'sfx_nade_pin' : arg === 'throw' ? 'sfx_nade_throw' : arg === 'bounce' ? 'sfx_nade_bounce' : arg === 'cook' ? 'sfx_nade_cook' : arg === 'stick' ? 'sfx_sticky_stick' : arg === 'cooked' ? 'sfx_nade_explode' : arg === 'explode' ? 'sfx_nade_explode' : 'sfx_nade_pin';
      break;
    case 'clay':
      id = arg === 'place' ? 'sfx_clay_place' : arg === 'beep' ? 'sfx_clay_beep' : arg === 'explode' ? 'sfx_clay_explode' : 'sfx_clay_place';
      break;
    case 'feel':
      id = arg === 'done' ? 'sfx_feel_complete' : 'sfx_feel_pickup';
      break;
    case 'gas': id = 'sfx_gremlin_gas'; break;
  }
  if (playBuf(id)) return;
  // missing file: a tiny unique-ish blip so the game still talks
  const h = id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  blip(180 + (h % 400), 0.08, 'square', 0.12);
}

export function stopEggSong() {
  eggPlaying = false;
  try { eggSrc && eggSrc.stop(); } catch { /* already stopped */ }
  eggSrc = null;
  if (eggEl) { eggEl.pause(); eggEl.src = ''; eggEl = null; }
}

export function playEggSong(src: string | undefined, volume = 0.6) {
  stopEggSong();
  initAudio();
  if (muted) return;
  const vol = Math.max(0, Math.min(1, volume));
  if (src && src.startsWith('data:audio/')) {
    eggEl = new Audio(src);
    eggEl.volume = vol;
    eggEl.loop = false;
    eggEl.onended = () => { eggPlaying = false; };
    eggEl.play().then(() => { eggPlaying = true; }).catch(() => { eggPlaying = false; });
    return;
  }
  const b = buffers.get('mus_egg_placeholder');
  if (ctx && master && b) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    g.gain.value = vol;
    s.buffer = b; s.connect(g); g.connect(master);
    s.onended = () => { eggPlaying = false; if (eggSrc === s) eggSrc = null; };
    s.start(); eggSrc = s; eggPlaying = true;
    return;
  }
  play('eggSong');
}

/* A quiet music-box shimmer while a power-up waits on the map (procedural, original). */
let humTimer: any = null, humStep = 0;
const HUM_NOTES = [784, 988, 1175, 988, 1319, 1175, 988, 880];
export function setPowerHum(on: boolean) {
  if (on && !humTimer) {
    humStep = 0;
    humTimer = setInterval(() => {
      if (!ctx || !master || muted) return;
      const f = HUM_NOTES[humStep++ % HUM_NOTES.length], t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.55);
    }, 260);
  } else if (!on && humTimer) { clearInterval(humTimer); humTimer = null; }
}
export function isPowerHumOn() { return !!humTimer; }

/* Zombie barrier tear: Artur's own two recordings (public/audio/sfx/zombie_barrier_tear_01/02.m4a, trimmed mono AAC).
   Decoded once; positional (StereoPanner + smoothstep distance gain); at most 3 at once, farthest dropped. */
const tearBufs: AudioBuffer[] = []; let tearLoading = false; const tearLast: number[] = [];
const tearVoices: { src: AudioBufferSourceNode; d: number }[] = [];
export const TEAR_FILES = ['zombie_barrier_tear_01', 'zombie_barrier_tear_02'];
/** Shipped default sounds (Artur's own files). Decoded once into `buffers`, where the resolver's built-in tier finds them. */
export const SHIPPED_FILES: Record<string, string> = { gun_fire_default_01: 'audio/sfx/gun_fire_default_01.m4a', gun_reload_default_01: 'audio/sfx/gun_reload_default_01.m4a', music_round_start_01: 'audio/music/music_round_start_01.m4a' };
export async function loadShippedSounds() {
  initAudio(); if (!ctx) return;
  const root = (import.meta as any).env?.BASE_URL || './';
  await Promise.all(Object.entries(SHIPPED_FILES).map(async ([id, path]) => { if (buffers.has(id)) return; const b = await fetchBuf(root + path); if (b) buffers.set(id, b); }));
}
export async function loadTearSounds() {
  if (tearLoading || !ctx) return; tearLoading = true;
  const root = ((import.meta as any).env?.BASE_URL || './') + 'audio/sfx/';
  const bufs = await Promise.all(TEAR_FILES.map(f => fetchBuf(root + f + '.m4a')));
  for (const b of bufs) if (b) tearBufs.push(b);
}
let listenerX = 0, listenerY = 0;
export function setListener(x: number, y: number) { listenerX = x; listenerY = y; }
export let lastTear: { file: string; gain: number; pan: number } | null = null;
/** Returns false when skipped (inaudible, limited, or no buffers). */
export function playTear(x: number, y: number): boolean {
  if (!ctx || !master || muted) return false;
  if (hasCustom('zombie_barrier_tear')) { const dx = x - listenerX, d = Math.hypot(dx, y - listenerY), g = spatialGain(d); return g >= SPATIAL_MIN_GAIN && !!playSlotBuf('zombie_barrier_tear', g * 0.9, spatialPan(dx)); }
  if (!tearBufs.length) { if (!tearLoading) loadTearSounds(); play('tear'); return false; }
  const dx = x - listenerX, dy = y - listenerY, d = Math.hypot(dx, dy), gain = spatialGain(d);
  if (gain < SPATIAL_MIN_GAIN) return false;
  const drop = voiceToDrop(tearVoices.map(v => v.d), d);
  if (drop === -1) return false;
  if (drop != null) { const v = tearVoices.splice(drop, 1)[0]; try { v.src.stop(); } catch { /* already done */ } }
  const i = pickVariant(tearBufs.length, tearLast); tearLast.push(i); if (tearLast.length > 4) tearLast.shift();
  const src = ctx.createBufferSource(), g = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  src.buffer = tearBufs[i]; g.gain.value = gain * 0.9;
  if (pan) { pan.pan.value = spatialPan(dx); src.connect(g); g.connect(pan); pan.connect(master); } else { src.connect(g); g.connect(master); }
  const voice = { src, d }; tearVoices.push(voice);
  src.onended = () => { const k = tearVoices.indexOf(voice); if (k >= 0) tearVoices.splice(k, 1); };
  src.start();
  lastTear = { file: TEAR_FILES[i], gain, pan: spatialPan(dx) };
  return true;
}

/* ---------- Admin sound slots: uploads (IndexedDB, this device only) override the shipped sounds ---------- */
let customBufs = new Map<string, { id: string; buf: AudioBuffer }[]>();
/** QA trail: the last sounds played through the slot system (which source won). */
export const playLog: { slot: string; from: string; at: number }[] = [];
const logPlay = (slot: string, from: string) => { playLog.push({ slot, from, at: Date.now() }); if (playLog.length > 60) playLog.shift(); };
const slotHist = new Map<string, number[]>();
/** Shared sounds (published by the admin for everyone): used for a slot only when this device has no upload of its own. */
let sharedFiles: { id: string; slot: string; data: ArrayBuffer }[] = [];
const sharedDecoded = new Map<string, AudioBuffer>();
let sharedSlots = new Set<string>();
export const isSharedSlot = (slot: string) => sharedSlots.has(slot);
export async function setSharedFiles(list: { id: string; slot: string; data: ArrayBuffer }[]) {
  sharedFiles = list; await reloadCustomSounds();
}
let needRedecode = false, reloading: Promise<string[]> | null = null;
/** Decode every upload and swap the table in one step (a play never sees a half-empty table). Returns the ids that would not decode. */
export function reloadCustomSounds(): Promise<string[]> {
  // calls made while one is running chain after it, so the last call always wins
  const run = async () => {
    initAudio(); const next = new Map<string, { id: string; buf: AudioBuffer }[]>(), bad: string[] = [];
    if (!ctx) return bad;
    needRedecode = ctx.state !== 'running';
    for (const f of await allSounds()) {
      const b = await decode(f.data); if (!b) { bad.push(f.id); continue; }
      if (!next.has(f.slot)) next.set(f.slot, []);
      next.get(f.slot)!.push({ id: f.id, buf: b });
    }
    // shared sounds fill the slots this device has no upload for, so rank is: own upload > shared > built-in
    const nextShared = new Set<string>(), live = new Set<string>(), localKeys = new Set(next.keys());
    for (const f of sharedFiles) {
      live.add(f.id); if (localKeys.has(f.slot)) continue;
      let b = sharedDecoded.get(f.id);
      if (!b) { b = (await decode(f.data)) || undefined; if (b) sharedDecoded.set(f.id, b); }
      if (!b) continue;
      if (!next.has(f.slot)) next.set(f.slot, []);
      next.get(f.slot)!.push({ id: 'shared:' + f.id, buf: b }); nextShared.add(f.slot);
    }
    for (const k of [...sharedDecoded.keys()]) if (!live.has(k)) sharedDecoded.delete(k);
    sharedSlots = nextShared;
    customBufs = next; return bad;
  };
  reloading = (reloading || Promise.resolve([] as string[])).then(run, run);
  return reloading;
}
export const hasCustom = (slot: string) => !!customBufs.get(slot)?.length;
export const customCount = (slot: string) => customBufs.get(slot)?.length || 0;
/** Random take from a slot's uploads, at most one repeat in a row. */
function pickSlot(slot: string, n: number) { const h = slotHist.get(slot) || []; const i = pickVariant(n, h); h.push(i); if (h.length > 4) h.shift(); slotHist.set(slot, h); return i; }
function route(src: AudioNode, gain: number, pan?: number) {
  const g = ctx!.createGain(); g.gain.value = gain; src.connect(g); if (capture) capture.push(g);
  if (pan != null && typeof (ctx as any).createStereoPanner === "function") { const p = ctx!.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master!); } else g.connect(master!);
}
function playSlotBuf(slot: string, vol = 1, pan?: number, loop = false): AudioBufferSourceNode | null {
  if (!ctx || !master || muted) return null;
  const list = customBufs.get(slot); if (!list?.length) return null;
  const s = ctx.createBufferSource(); s.buffer = list[pickSlot(slot, list.length)].buf; s.loop = loop; route(s, vol, pan); s.start(); logPlay(slot, 'upload'); return s;
}
/** Play a slot: upload, else built-in, else class / group default upload, else procedural. Optional position. */
export function playSlot(slot: string, at?: { x: number; y: number }, vol = 1): boolean {
  if (!ctx || !master || muted) return false;
  let gain = vol, pan: number | undefined;
  if (at) { const dx = at.x - listenerX, d = Math.hypot(dx, at.y - listenerY); gain *= spatialGain(d); if (gain < SPATIAL_MIN_GAIN) return false; pan = spatialPan(dx); }
  const r = resolveSound(slot, hasCustom, id => buffers.has(id));
  if (r.from === 'upload' || r.from === 'class') { const ok = !!playSlotBuf(r.slot, gain, pan); if (ok && r.slot !== slot) logPlay(slot, 'class'); return ok; }
  if (r.from === 'builtin') { logPlay(slot, 'builtin'); const s = ctx.createBufferSource(); s.buffer = buffers.get(r.ids[pickSlot(slot, r.ids.length)])!; route(s, gain, pan); s.start(); return true; }
  if (r.from === 'procedural') { logPlay(slot, 'procedural'); return procSound(r.proc, gain, pan); }
  return false;
}
/* Gunshots: voice stealing (the previous shot of the same gun fades out in ~60 ms), caps, small pitch / volume variation. */
interface LiveShot extends ShotVoice { src: AudioBufferSourceNode; g: GainNode }
const liveShots: LiveShot[] = [];
export const shotStats = { started: 0, faded: 0, dropped: 0 };
export function playShot(gun: string, slot: string, at?: { x: number; y: number }, vol = 1): boolean {
  if (!ctx || !master || muted) return false;
  let gain = vol, pan: number | undefined;
  if (at) { const dx = at.x - listenerX, d = Math.hypot(dx, at.y - listenerY); gain *= spatialGain(d); if (gain < SPATIAL_MIN_GAIN) return false; pan = spatialPan(dx); }
  const r = resolveSound(slot, hasCustom, id => buffers.has(id));
  let buf: AudioBuffer | undefined;
  if (r.from === 'upload' || r.from === 'class') { const l = customBufs.get(r.slot); if (l?.length) buf = l[pickSlot(r.slot, l.length)].buf; }
  else if (r.from === 'builtin') buf = buffers.get(r.ids[pickSlot(slot, r.ids.length)]);
  if (!buf) return playSlot(slot, at, vol);
  const now = ctx.currentTime, plan = stealPlan(liveShots, gun);
  for (const v of plan.fade) { v.fading = true; shotStats.faded++; v.g.gain.cancelScheduledValues(now); v.g.gain.setValueAtTime(v.g.gain.value, now); v.g.gain.linearRampToValueAtTime(0, now + STEAL_FADE_MS / 1000); try { v.src.stop(now + STEAL_FADE_MS / 1000 + 0.01); } catch { /* ended */ } }
  for (const v of plan.drop) { shotStats.dropped++; try { v.src.stop(); } catch { /* ended */ } liveShots.splice(liveShots.indexOf(v), 1); }
  const vr = shotVariation(), src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf; src.playbackRate.value = vr.rate; g.gain.value = gain * vr.gain; src.connect(g);
  if (pan != null && typeof (ctx as any).createStereoPanner === 'function') { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(master); } else g.connect(master);
  const v: LiveShot = { gun, start: now, src, g }; liveShots.push(v);
  src.onended = () => { const k = liveShots.indexOf(v); if (k >= 0) liveShots.splice(k, 1); };
  src.start(); shotStats.started++; logPlay(slot, r.from === 'upload' ? 'upload' : r.from);
  return true;
}
/* Procedural defaults (code-made, original): gun classes, groans per type, a soft room bed. */
let noiseBuf: AudioBuffer | null = null;
function noise() { if (!noiseBuf && ctx) { const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = i % 2 ? w : last * 3.5; } noiseBuf = b; } return noiseBuf!; }
function nBurst(t: number, dur: number, f: number, q: number, g0: number, gain: number, pan?: number, type: BiquadFilterType = 'bandpass') {
  const s = ctx!.createBufferSource(), fl = ctx!.createBiquadFilter(), g = ctx!.createGain(); s.buffer = noise(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  g.gain.setValueAtTime(g0 * gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(fl); fl.connect(g); route(g, 1, pan); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
function tone(t: number, dur: number, f0: number, f1: number, type: OscillatorType, g0: number, gain: number, pan?: number) {
  const o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(g0 * gain, t + Math.min(0.03, dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); route(g, 1, pan); o.start(t); o.stop(t + dur + 0.02);
}
const GUN_FIRE: Record<string, [number, number, number]> = { pistol: [1800, 0.12, 0.5], smg: [2200, 0.08, 0.4], rifle: [1300, 0.16, 0.6], shotgun: [700, 0.3, 0.8], lmg: [1000, 0.14, 0.6], sniper: [900, 0.35, 0.8], launcher: [300, 0.45, 0.9], wonder: [0, 0, 0], special: [1500, 0.1, 0.4] };
export function procSound(name: string, gain = 1, pan?: number): boolean {
  if (!ctx || !master || muted) return false;
  const t = ctx.currentTime, [kind, a, b] = name.split(':');
  if (kind === 'gun') {
    if (b === 'empty') { tone(t, 0.015, 2600, 2400, 'square', 0.15, gain, pan); tone(t + 0.03, 0.02, 1300, 1200, 'square', 0.1, gain, pan); return true; }
    if (b === 'reload') { for (const [dt, f] of [[0, 1500], [0.18, 900], [0.42, 2100]] as [number, number][]) nBurst(t + dt, 0.05, f, 6, 0.5, gain, pan); return true; }
    if (a === 'wonder') { tone(t, 0.35, 1400, 180, 'sawtooth', 0.18, gain, pan); tone(t, 0.25, 2600, 600, 'sine', 0.12, gain, pan); return true; }
    const [f, d, g0] = GUN_FIRE[a] || GUN_FIRE.rifle; nBurst(t, d, f, 0.8, g0, gain, pan, 'lowpass'); tone(t, d * 0.8, 160, 50, 'sine', g0 * 0.6, gain, pan); return true;
  }
  if (kind === 'groan') {
    const base = a === 'brute' ? 65 : a === 'skitter' ? 210 : a === 'gremlin' ? 320 : 105, dur = a === 'skitter' ? 0.45 : 0.9 + Math.random() * 0.4;
    tone(t, dur, base * (1 + Math.random() * 0.15), base * 0.7, 'sawtooth', 0.09, gain, pan); tone(t + 0.05, dur * 0.9, base * 1.5, base, 'triangle', 0.05, gain, pan);
    if (a === 'skitter') nBurst(t, 0.4, 3500, 2, 0.12, gain, pan); return true;
  }
  return false;
}
function procAmbience(): AudioBufferSourceNode | null {
  if (!ctx || !master) return null;
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise(); s.loop = true; fl.type = 'lowpass'; fl.frequency.value = 320; g.gain.value = 0.03;
  s.connect(fl); fl.connect(g); g.connect(master); s.start(); return s;
}
export function previewFile(slot: string, id: string) {
  initAudio(); if (!ctx || !master) return;
  const f = customBufs.get(slot)?.find(x => x.id === id); if (!f) return;
  const s = ctx.createBufferSource(); s.buffer = f.buf; route(s, 1); s.start();
}
export function previewSlot(slot: string) {
  initAudio(); if (slot === 'zombie_barrier_tear' && !hasCustom(slot)) { setListener(0, 0); playTear(0, 0); return; }
  if (slot === 'powerup_loop' && !hasCustom(slot)) { setPowerHum(true); setTimeout(() => setPowerHum(false), 2200); return; }
  if (SLOT_BY_ID.get(slot)?.loop) { const r = resolveSound(slot, hasCustom, id => buffers.has(id)); if (r.from === 'procedural') { const a = procAmbience(); setTimeout(() => { try { a?.stop(); } catch { /* */ } }, 2500); return; } if (r.from === 'upload' || r.from === 'class') { const a = playSlotBuf(r.slot, 0.8); setTimeout(() => { try { a?.stop(); } catch { /* */ } }, 6000); return; } }
  if (!playSlot(slot)) blip(440, 0.12, 'sine', 0.2);
}
/** Empty-mag hammer click: an upload for gun_<id>_empty, else a small procedural click. */
export function playGunEmpty(gun: string) {
  if (!ctx || !master || muted) return;
  if (playSlot(gunSlotFor(gun, 'empty'), undefined, 0.9)) return;
  procSound('gun:pistol:empty', 0.9);
}
/** How often a trigger-less slot plays (idle groans, ambience one-shots); Admin can change it. */
export function slotFreq(slot: string): Freq {
  const def = SLOT_BY_ID.get(slot)?.freq || { min: 4, max: 8 };
  try { const all = JSON.parse(localStorage.getItem('gy_sound_freq') || '{}'); return clampFreq(all[slot], def); } catch { return def; }
}
export function setSlotFreq(slot: string, f: Freq) {
  try { const all = JSON.parse(localStorage.getItem('gy_sound_freq') || '{}'); all[slot] = clampFreq(f, SLOT_BY_ID.get(slot)?.freq || f); localStorage.setItem('gy_sound_freq', JSON.stringify(all)); } catch { /* private mode */ }
}
/* Room ambience: a looping (or every min..max s) upload for the room the player stands in. */
let ambSlot = '', ambSrc: AudioBufferSourceNode | null = null, ambNext = 0;
export function setAmbience(slot: string | null, now: number) {
  if (slot !== ambSlot) { try { ambSrc?.stop(); } catch { /* done */ } ambSrc = null; ambSlot = slot || ''; ambNext = now; }
  if (!slot || muted || !ctx) return;
  const r = resolveSound(slot, hasCustom, id => buffers.has(id));
  const src = r.from === 'upload' || r.from === 'class' ? r.slot : null, f = slotFreq(src || slot);
  if (f.max <= 0) { if (!ambSrc) ambSrc = src ? playSlotBuf(src, 0.5, undefined, true) : r.from === 'procedural' ? procAmbience() : null; return; }
  if (now >= ambNext) { if (src) playSlotBuf(src, 0.5); else if (r.from === 'procedural' && !ambSrc) ambSrc = procAmbience(); ambNext = now + f.min + Math.random() * (f.max - f.min); }
}
export const ambienceSlot = () => ambSlot;
export function resolvedFrom(slot: string) { return resolveSound(slot, hasCustom, id => buffers.has(id)); }
