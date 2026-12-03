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
  try { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.35; master.connect(ctx.destination); } catch { ctx = null; }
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
  try { return await ctx.decodeAudioData(buf.slice(0)); } catch { return null; }
}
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
  const b = buffers.get(id); if (!b) return false;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  g.gain.value = vol;
  s.buffer = b; s.connect(g); g.connect(master); s.start();
  return true;
}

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
export function play(name: string, arg?: string) {
  initAudio();
  let id = name;
  switch (name) {
    case 'shot': id = fireId(arg) || 'sfx_gun_m1911_fire'; break;
    case 'reload': id = reloadId(arg) || 'sfx_gun_m1911_reload'; break;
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
    case 'round': id = arg === 'swarm' ? 'sfx_dog_round_start' : 'sfx_round_start'; break;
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
