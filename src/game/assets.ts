/* Art pipeline. Reads public/assets/manifest.json. Every slot loads Artur's file if there is one,
   and falls back to a plain generated placeholder if the file is missing or fails to load.
   Code only ever asks for a key ("zombie_brute", "drop_onetap"...), never a file name. */
import Phaser from 'phaser';
import { registerPlayerSheet, PLAYER_ANIMS } from './playerArt';
import { registerAllZombieSheets, ZOMBIE_ANIMS, CRAWLER_ANIMS } from './zombieArt';

export interface AnimSpec { frames: number[]; fps: number; loop?: boolean }
export interface SpriteSpec { file: string | null; frameWidth: number; frameHeight: number; scale?: number; anims?: Record<string, AnimSpec> }
export interface Manifest { version: number; sprites: Record<string, SpriteSpec>; images: Record<string, string | null>; floorArt: Record<string, string | null> }

export const SPRITE_KEYS = ['player', 'zombie_walker', 'zombie_walker_b', 'zombie_walker_c', 'zombie_crawler', 'zombie_brute', 'zombie_skitter', 'zombie_gremlin'];
export const IMAGE_KEYS = ['station_gun', 'station_perk', 'station_power', 'station_bench', 'station_crate', 'door_closed', 'window_board',
  'drop_fullclip', 'drop_twicenice', 'drop_bigboom', 'drop_onetap', 'drop_boardblitz', 'drop_firesale', 'fx_muzzle', 'fx_spark', 'fx_goo',
  'station_trap', 'station_pad', 'station_tel', 'station_nade', 'station_clay', 'station_sticky', 'station_howie', 'feel_reel', 'perk_jugg', 'perk_speedy', 'perk_tapioca', 'perk_revive'];

export const art = { manifest: null as Manifest | null, real: new Set<string>(), anims: new Set<string>() };

export async function fetchManifest(): Promise<Manifest> {
  try { const r = await fetch('./assets/manifest.json', { cache: 'no-cache' }); if (r.ok) return await r.json(); } catch { /* offline first run: placeholders */ }
  return { version: 1, sprites: {}, images: {}, floorArt: {} };
}

/** Queue Artur's files on the Phaser loader. Missing ones are simply skipped. */
export function queueArt(scene: Phaser.Scene, m: Manifest) {
  art.manifest = m;
  for (const [key, s] of Object.entries(m.sprites || {})) if (!key.startsWith('_') && s && typeof s === 'object' && s.file) scene.load.spritesheet(key, 'assets/' + s.file, { frameWidth: s.frameWidth, frameHeight: s.frameHeight });
  for (const [key, f] of Object.entries(m.images || {})) if (!key.startsWith('_') && typeof f === 'string' && f) scene.load.image(key, 'assets/' + f);
  for (const [key, f] of Object.entries(m.floorArt || {})) if (!key.startsWith('_') && typeof f === 'string' && f) scene.load.image('floor:' + key, 'assets/' + f);
  scene.load.on('filecomplete', (key: string) => art.real.add(key));
}

/** After loading: register animations for real sheets, and draw placeholders for anything missing. */
export function finishArt(scene: Phaser.Scene) {
  const m = art.manifest!;
  const missingZombies: string[] = [];
  for (const key of SPRITE_KEYS) {
    const s = m.sprites[key];
    if (key === 'player' && !(art.real.has(key) && s)) {
      registerPlayerSheet(scene, 'player');
      for (const name of Object.keys(PLAYER_ANIMS)) art.anims.add('player:' + name);
      continue;
    }
    if (art.real.has(key) && s) {
      for (const [name, a] of Object.entries(s.anims || {})) {
        scene.anims.create({ key: key + ':' + name, frames: a.frames.map(fr => ({ key, frame: fr })), frameRate: a.fps, repeat: a.loop ? -1 : 0 });
        art.anims.add(key + ':' + name);
      }
    } else if (key.startsWith('zombie_')) missingZombies.push(key);
    else placeholderBody(scene, key);
  }
  if (missingZombies.length) {
    registerAllZombieSheets(scene);
    for (const key of missingZombies) {
      const anims = (key === 'zombie_crawler' || key === 'zombie_gremlin') ? CRAWLER_ANIMS : ZOMBIE_ANIMS;
      for (const name of Object.keys(anims)) art.anims.add(key + ':' + name);
    }
  }
  for (const key of IMAGE_KEYS) if (!art.real.has(key)) placeholderImage(scene, key);
}

export function spriteScale(key: string): number { const s = art.manifest?.sprites[key]; return art.real.has(key) && s ? s.scale || 0.5 : 1; }

// ---------- plain placeholders (deliberately simple: Artur replaces them) ----------
function placeholderBody(scene: Phaser.Scene, key: string) {
  const look: Record<string, [number, number, number]> = { player: [15, 0x6fb7e0, 0x1d3b50], zombie_walker: [13, 0x6c9a52, 0x2f4a24], zombie_brute: [21, 0x7c6aa0, 0x3a2f52], zombie_skitter: [9, 0x9c4fd1, 0x4a2266], zombie_gremlin: [10, 0xb8d050, 0x3a4a14] };
  const [r, fill, line] = look[key] || [12, 0x999999, 0x333333];
  const g = scene.make.graphics({}, false), S = r * 2 + 8;
  g.fillStyle(fill, 1).fillCircle(S / 2, S / 2, r).lineStyle(2, line, 1).strokeCircle(S / 2, S / 2, r);
  g.fillStyle(line, 1).fillRect(S / 2 + r * 0.35, S / 2 - 2, r * 0.75, 4); // facing marker: sprites face right (east)
  g.generateTexture(key, S, S); g.destroy();
}
function placeholderImage(scene: Phaser.Scene, key: string) {
  const g = scene.make.graphics({}, false);
  const box = (w: number, h: number, fill: number, line = 0x111111) => { g.fillStyle(fill, 1).fillRoundedRect(1, 1, w - 2, h - 2, 4).lineStyle(2, line, 1).strokeRoundedRect(1, 1, w - 2, h - 2, 4); g.generateTexture(key, w, h); };
  const dropCol: Record<string, number> = { drop_fullclip: 0xffd84a, drop_twicenice: 0x5fe08a, drop_bigboom: 0xff6a3d, drop_onetap: 0x8fb7ff, drop_boardblitz: 0xd9a066, drop_firesale: 0xff7a3a };
  if (key === 'station_gun') box(32, 32, 0xb08a4a);
  else if (key === 'station_perk') box(32, 32, 0xc0504d);
  else if (key === 'station_power') box(32, 32, 0x4f8fbf);
  else if (key === 'station_bench') box(32, 32, 0x8a63c5);
  else if (key === 'station_crate') box(32, 32, 0x7a5a32);
  else if (key === 'station_trap') box(28, 28, 0x7ec8e8);
  else if (key === 'station_pad') box(36, 36, 0x6aa0c8);
  else if (key === 'station_tel') box(36, 36, 0xc8a0e8);
  else if (key === 'station_nade') box(32, 32, 0xc9a14a);
  else if (key === 'station_clay') box(32, 32, 0x6a8a4a);
  else if (key === 'station_sticky') box(32, 32, 0xc45a3a);
  else if (key === 'station_howie') box(32, 32, 0xc9a44a);
  else if (key.startsWith('perk_')) box(32, 32, 0xc0504d);
  else if (key === 'feel_reel') box(28, 28, 0xe8c44a);
  else if (key === 'door_closed') box(40, 40, 0x5a4a3a, 0x2a2018);
  else if (key === 'window_board') { g.fillStyle(0x9a7044, 1).fillRect(0, 0, 40, 6); g.generateTexture(key, 40, 6); }
  else if (dropCol[key]) { g.fillStyle(dropCol[key], 1).fillCircle(14, 14, 12).lineStyle(2, 0x000000, 1).strokeCircle(14, 14, 12); g.generateTexture(key, 28, 28); }
  else if (key === 'fx_muzzle') { g.fillStyle(0xfff0b0, 1).fillCircle(12, 12, 10); g.generateTexture(key, 24, 24); }
  else if (key === 'fx_spark') { g.fillStyle(0xffffff, 1).fillRect(0, 0, 4, 4); g.generateTexture(key, 4, 4); }
  else if (key === 'fx_goo') { g.fillStyle(0x7ee04a, 1).fillCircle(8, 8, 8); g.generateTexture(key, 16, 16); }
  else box(24, 24, 0x888888);
  g.destroy();
}
