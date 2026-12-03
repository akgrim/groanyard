/* Every game sound slot (Admin > Sound settings). A slot id is snake_case category_event; uploaded files are named
   <slot>_<nn>. `legacy` lists the shipped sound ids that play when the slot has no uploads. */
import { WEAPONS, KENO_ROOMS } from '../sim';
import { gunClass, GUN_CLASSES } from './gunClass';

export type SoundSection = 'sfx' | 'groans' | 'music' | 'guns';
export interface SoundSlot {
  id: string; label: string; section: SoundSection; legacy: string[]; freq?: { min: number; max: number }; loop?: boolean; maxBytes: number;
  /** class / group default slot used when this slot has no upload and no built-in sound */
  fallback?: string;
  /** procedural (code-made) sound used when nothing else is there: 'gun:<class>:<event>', 'groan:<type>', 'ambience' */
  proc?: string;
  /** a group-default slot: lists the slots it covers (the "Set to all" button copies its uploads to them) */
  covers?: string[];
  /** shipped default file ids (public/audio/...): beat the older built-in sounds, lose to any upload */
  shipped?: string[];
}
export const SECTION_TITLES: Record<SoundSection, string> = { sfx: 'General SFX', groans: 'Zombie groans', music: 'Music & ambience', guns: 'Gun sounds' };
const KB = 1024, SFX_MAX = 2 * 1024 * KB, MUSIC_MAX = 8 * 1024 * KB;

const S = (id: string, label: string, legacy: string[] = []): SoundSlot => ({ id, label, section: 'sfx', legacy, maxBytes: SFX_MAX });
const GENERAL: SoundSlot[] = [
  S('zombie_barrier_tear', 'Zombie tears a barrier board', ['zombie_barrier_tear_01', 'zombie_barrier_tear_02']),
  S('window_board', 'Player repairs a board', ['sfx_window_board']),
  S('zombie_enter', 'Zombie climbs in', ['sfx_zombie_enter']),
  S('zombie_attack', 'Zombie swipe', ['sfx_zombie_attack']),
  S('zombie_hit', 'Bullet hits a zombie', ['sfx_zombie_hit']), S('zombie_hit_head', 'Headshot hit', ['sfx_zombie_hit_head']),
  S('zombie_kill', 'Zombie dies', ['sfx_zombie_kill']), S('zombie_kill_head', 'Headshot kill', ['sfx_zombie_kill_head']),
  S('bullet_impact_wall', 'Bullet hits a wall', ['sfx_bullet_impact_wall']),
  S('door_open', 'Door / debris opens', ['sfx_door_open']),
  S('wallbuy_buy', 'Wall buy / purchase', ['sfx_buy']), S('wallbuy_ammo', 'Wall-buy ammo', ['sfx_ammo_buy']),
  S('ui_deny', 'Not enough points', ['ui_deny']),
  S('box_open', 'Mystery Box opens', ['sfx_box_open']), S('box_spin', 'Box spin', ['sfx_box_spin']), S('box_ready', 'Box weapon ready', ['sfx_box_ready']),
  S('box_teddy', 'Teddy laugh', ['sfx_teddy_laugh']), S('box_move', 'Box flies away', ['sfx_box_move']),
  S('power_on', 'Power switch', ['sfx_power_on']),
  S('perk_ironhide', 'Ironhide jingle', ['sfx_perk_ironhide_jingle']), S('perk_quickhands', 'Quickhands jingle', ['sfx_perk_quickhands_jingle']),
  S('perk_rapidpulse', 'Rapidpulse jingle', ['sfx_perk_rapidpulse_jingle']), S('perk_secondwind', 'Second Wind jingle', ['sfx_perk_secondwind_jingle']),
  S('pap_start', 'Pack-a-Lunch starts', ['sfx_pap_start']), S('pap_done', 'Pack-a-Lunch done', ['sfx_pap_done']),
  S('powerup_spawn', 'Power-up appears', ['sfx_powerup_spawn']), { ...S('powerup_loop', 'Power-up waiting (quiet loop)'), loop: true },
  S('powerup_max_ammo', 'Max Ammo', ['sfx_powerup_fullclip']), S('powerup_double_points', 'Double Points', ['sfx_powerup_twicenice']),
  S('powerup_nuke', 'Nuke', ['sfx_powerup_bigboom']), S('powerup_insta_kill', 'Insta-Kill', ['sfx_powerup_onetap']),
  S('powerup_carpenter', 'Carpenter', ['sfx_powerup_boardblitz']), S('powerup_fire_sale', 'Fire Sale', ['sfx_powerup_firesale']),
  S('trap_buy', 'Trap bought', ['sfx_trap_buy']), S('trap_start', 'Trap starts', ['sfx_trap_start']), S('trap_zap', 'Trap kills', ['sfx_trap_zap']),
  S('trap_zap_player', 'Trap hurts a player', ['sfx_trap_zap_player']), S('trap_end', 'Trap stops', ['sfx_trap_end']), S('trap_ready', 'Trap recharged', ['sfx_trap_ready']),
  S('tele_link', 'Teleporter linked', ['sfx_tele_link']), S('tele_ready', 'Teleporter ready', ['sfx_tele_ready']), S('tele_use', 'Teleport', ['sfx_tele_use']),
  S('tele_return', 'Teleport back', ['sfx_tele_return']), S('tele_cool', 'Teleporter cooling', ['sfx_tele_cool']), S('tele_short', 'Teleporter shorts out', ['sfx_tele_short']),
  S('nade_pin', 'Grenade pin', ['sfx_nade_pin']), S('nade_cook', 'Grenade cook', ['sfx_nade_cook']), S('nade_throw', 'Grenade throw', ['sfx_nade_throw']),
  S('nade_bounce', 'Grenade bounce', ['sfx_nade_bounce']), S('nade_explode', 'Grenade explodes', ['sfx_nade_explode']), S('sticky_stick', 'Sticky sticks', ['sfx_sticky_stick']),
  S('clay_place', 'Claymore placed', ['sfx_clay_place']), S('clay_beep', 'Claymore beep', ['sfx_clay_beep']), S('clay_explode', 'Claymore explodes', ['sfx_clay_explode']),
  S('explosion_small', 'Explosion', ['sfx_explode']), S('explosion_big', 'Big explosion', ['sfx_explode_big']), S('gremlin_gas', 'Gremlin gas', ['sfx_gremlin_gas']),
  S('feel_pickup', 'Film Feel found', ['sfx_feel_pickup']), S('feel_complete', 'Film Feels complete', ['sfx_feel_complete']),
  S('egg_hum', 'Meteor-wright rock hum', ['sfx_egg_hum']), S('egg_activate', 'Meteor-wright rock activated', ['sfx_egg_activate']),
  S('player_hurt', 'Player hurt', ['sfx_player_hurt']), S('player_down', 'Player down', ['sfx_player_down']), S('player_revive', 'Player revived', ['sfx_player_revive']),
  S('player_knife', 'Knife', ['sfx_player_knife']),
  S('ui_click', 'Menu click', ['ui_click']), S('ui_pause', 'Pause', ['ui_pause']), S('ui_back', 'Menu back', ['ui_back'])
];
const G = (id: string, label: string, legacy: string[], min: number, max: number): SoundSlot => ({ id, label, section: 'groans', legacy, freq: { min, max }, maxBytes: SFX_MAX, fallback: 'zombie_groan_default', proc: 'groan:' + id.replace('zombie_groan_', '') });
export const GROAN_SLOTS: SoundSlot[] = [
  { id: 'zombie_groan_default', label: 'Default groan (any zombie type with no sound of its own)', section: 'groans', legacy: [], maxBytes: SFX_MAX, proc: 'groan:walker', covers: ['zombie_groan_walker', 'zombie_groan_brute', 'zombie_groan_skitter', 'zombie_groan_gremlin'] },
  G('zombie_groan_walker', 'Walker idle groan', ['sfx_zombie_groan_1', 'sfx_zombie_groan_2', 'sfx_zombie_groan_3', 'sfx_zombie_groan_4'], 3, 7),
  G('zombie_groan_brute', 'Brute (boss) idle groan', ['sfx_zombie_groan_3', 'sfx_zombie_groan_4'], 6, 12),
  G('zombie_groan_skitter', 'Skitter (crawler) idle hiss', ['sfx_zombie_groan_1'], 5, 10),
  G('zombie_groan_gremlin', 'Gremlin (power-switch spoof) groan', ['sfx_zombie_gremlin_groan'], 4, 9)
];
const M = (id: string, label: string, legacy: string[] = [], extra: Partial<SoundSlot> = {}): SoundSlot => ({ id, label, section: 'music', legacy, maxBytes: MUSIC_MAX, ...extra });
const AMB = { loop: true, freq: { min: 0, max: 0 }, fallback: 'ambience_default', proc: 'ambience' };
const ROOM_AMB_IDS = ['ambience_title_room', ...KENO_ROOMS.flatMap((rooms, f) => rooms.map(r => roomSlotIdOf(f, r.name)))];
function roomSlotIdOf(floor: number, name: string) { return 'ambience_' + (floor === 0 ? '' : 'f' + floor + '_') + name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }
export const roomSlotId = (floor: number, name: string) => roomSlotIdOf(floor, name);
export const MUSIC_SLOTS: SoundSlot[] = [
  M('music_round_start', 'Round start', ['sfx_round_start'], { shipped: ['music_round_start_01'] }), M('music_round_end', 'Round end', ['sfx_round_end']),
  M('music_swarm_round_start', 'Swarm round start', ['sfx_dog_round_start']), M('music_swarm_round_end', 'Swarm round end', ['sfx_dog_round_end']),
  M('music_game_over', 'Game over', ['sfx_game_over']), M('music_egg_song', 'Easter egg song (3 Meteor-wright rocks)', ['sfx_egg_complete']),
  M('ambience_default', 'Default room ambience (every room with no ambience of its own)', [], { loop: true, freq: { min: 0, max: 0 }, proc: 'ambience', covers: ROOM_AMB_IDS }),
  M('ambience_title_room', 'Title room ambience', [], AMB),
  ...KENO_ROOMS.flatMap((rooms, f) => rooms.map(r => M(roomSlotIdOf(f, r.name), r.name + ' ambience', [], AMB)))
];
const GUN_EVENTS = ['fire', 'reload', 'empty'] as const;
const evLabel = (ev: string) => ev === 'empty' ? 'hammer click (empty)' : ev;
export const gunClassOf = (id: string) => gunClass(id, WEAPONS[id]);
/** Artur's default gun sounds, shipped for every gun (see SOUNDS.md credits) */
const SHIPPED_GUN: Record<string, string | undefined> = { fire: 'gun_fire_default_01', reload: 'gun_reload_default_01' };
const PER_GUN: SoundSlot[] = Object.keys(WEAPONS).flatMap(id => GUN_EVENTS.map(ev => ({
  id: `gun_${id}_${ev}`, label: `${WEAPONS[id].name}: ${evLabel(ev)}`, section: 'guns' as SoundSection,
  legacy: ev === 'empty' ? [] : [`sfx_gun_${id}_${ev}`], maxBytes: SFX_MAX,
  fallback: `gunclass_${gunClassOf(id)}_${ev}`, proc: `gun:${gunClassOf(id)}:${ev}`, ...(SHIPPED_GUN[ev] ? { shipped: [SHIPPED_GUN[ev]!] } : {})
})));
const CLASS_SLOTS: SoundSlot[] = GUN_CLASSES.flatMap(cls => GUN_EVENTS.map(ev => ({
  id: `gunclass_${cls}_${ev}`, label: `Class default, ${cls}: ${evLabel(ev)}`, section: 'guns' as SoundSection, legacy: [], maxBytes: SFX_MAX,
  proc: `gun:${cls}:${ev}`, ...(SHIPPED_GUN[ev] ? { shipped: [SHIPPED_GUN[ev]!] } : {}), covers: PER_GUN.filter(g => g.fallback === `gunclass_${cls}_${ev}`).map(g => g.id)
}))).filter(s => s.covers!.length);
export const GUN_SLOTS: SoundSlot[] = [...PER_GUN, ...CLASS_SLOTS];
export const SOUND_SLOTS: SoundSlot[] = [...GENERAL, ...GROAN_SLOTS, ...MUSIC_SLOTS, ...GUN_SLOTS];
export const SLOT_BY_ID = new Map(SOUND_SLOTS.map(s => [s.id, s]));
/** legacy id -> slot id, so old play() calls find uploads */
export const SLOT_OF_LEGACY = new Map<string, string>();
for (const s of SOUND_SLOTS) for (const l of s.legacy) if (!SLOT_OF_LEGACY.has(l)) SLOT_OF_LEGACY.set(l, s.id);

export const SOUND_EXTS = ['m4a', 'mp3', 'ogg', 'wav'];
export const MAX_FILES_PER_SLOT = 8;
/** Upload check: allowed type and size. Returns null when fine, else the reason. */
export function uploadProblem(slot: SoundSlot | undefined, name: string, type: string, size: number): string | null {
  if (!slot) return 'Unknown sound slot.';
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (!SOUND_EXTS.includes(ext)) return 'Use an .m4a, .mp3, .ogg or .wav file.';
  if (type && !/^audio\/|^video\/mp4$|^application\/ogg$/.test(type)) return 'That file is not audio.';
  if (size <= 0) return 'That file is empty.';
  if (size > slot.maxBytes) return `Too big: ${(size / 1048576).toFixed(1)} MB (max ${(slot.maxBytes / 1048576).toFixed(0)} MB for this slot).`;
  return null;
}
/** Uploaded file name in the game's convention: <slot>_<nn>.<ext> */
export const uploadName = (slot: string, n: number, ext: string) => `${slot}_${String(n).padStart(2, '0')}.${ext.toLowerCase()}`;
export interface Freq { min: number; max: number }
export function clampFreq(f: Partial<Freq> | undefined, def: Freq): Freq {
  let min = Number(f?.min), max = Number(f?.max);
  if (!Number.isFinite(min)) min = def.min; if (!Number.isFinite(max)) max = def.max;
  min = Math.max(0, Math.min(600, min)); max = Math.max(min, Math.min(600, max));
  return { min, max };
}

/** Which sound plays for a slot. Order: upload on the slot, then its built-in sound(s), then the class / group
 *  default (its upload), then the procedural default. Defaults never replace an upload or a built-in. */
export type Resolved = { from: 'upload'; slot: string } | { from: 'builtin'; ids: string[] } | { from: 'class'; slot: string } | { from: 'procedural'; proc: string } | { from: 'none' };
export function resolveSound(slotId: string, hasUpload: (slot: string) => boolean, hasBuiltin: (id: string) => boolean): Resolved {
  const s = SLOT_BY_ID.get(slotId); if (!s) return { from: 'none' };
  if (hasUpload(s.id)) return { from: 'upload', slot: s.id };
  const sh = (s.shipped || []).filter(hasBuiltin); if (sh.length) return { from: 'builtin', ids: sh };
  const ids = s.legacy.filter(hasBuiltin); if (ids.length) return { from: 'builtin', ids };
  if (s.fallback) {
    const fb = SLOT_BY_ID.get(s.fallback);
    if (fb && hasUpload(fb.id)) return { from: 'class', slot: fb.id };
    const fids = fb ? fb.legacy.filter(hasBuiltin) : []; if (fids.length) return { from: 'builtin', ids: fids };
  }
  const proc = s.proc || (s.fallback && SLOT_BY_ID.get(s.fallback)?.proc);
  return proc ? { from: 'procedural', proc } : { from: 'none' };
}
