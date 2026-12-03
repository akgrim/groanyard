/* Top-down zombie placeholders matching the player: head, shoulders, arms, legs, face RIGHT.
   The game rotates the sprite to movement direction. Used when a real sheet is missing;
   the Starter Pack ships the same poses as PNGs Artur can replace by file name. */
import Phaser from 'phaser';

export const Z_FRAME = 64;
export const Z_FRAMES = 16; // walk 0-3, run 4-7, tear 8-9, attack 10-11, hit 12, death 13-15
export const Z_BRUTE = 96;
export const Z_DOG = 64;

export type ZPalette = {
  skin: string; skinL: string; shirt: string; shirtL: string; pants: string; pantsL: string;
  hair: string; boot: string; stain?: string; eye?: string;
};

export const WALKER_PALETTES: ZPalette[] = [
  { skin: '#8aa56a', skinL: '#3a4a28', shirt: '#5a6a48', shirtL: '#2a3220', pants: '#3a3a32', pantsL: '#1a1a16', hair: '#2a2418', boot: '#1a1410', stain: '#5a3028', eye: '#3a1010' },
  { skin: '#9a8a62', skinL: '#4a3a22', shirt: '#3a5a7a', shirtL: '#1a3048', pants: '#2a2e38', pantsL: '#12141a', hair: '#1a1814', boot: '#14120e', stain: '#4a2820', eye: '#4a1414' },
  { skin: '#7a6a52', skinL: '#3a2e22', shirt: '#c8c0b0', shirtL: '#6a6258', pants: '#4a3a32', pantsL: '#221814', hair: '#181410', boot: '#12100c', stain: '#8a3028', eye: '#5a1010' }
];
const CRAWLER_PAL: ZPalette = { skin: '#7a8a58', skinL: '#323e22', shirt: '#4a3a32', shirtL: '#241c18', pants: '#2a221c', pantsL: '#12100c', hair: '#1c1812', boot: '#100e0c', stain: '#6a2020', eye: '#5a0808' };
const GREMLIN_PAL: ZPalette = { skin: '#c8e050', skinL: '#4a5a14', shirt: '#6a7a28', shirtL: '#323810', pants: '#3a4a14', pantsL: '#1a2208', hair: '#3a4810', boot: '#2a300c', stain: '#80a020', eye: '#204000' };
const BRUTE_PAL: ZPalette = { skin: '#6a5a72', skinL: '#2a2230', shirt: '#3a2e48', shirtL: '#161018', pants: '#2a2430', pantsL: '#100c14', hair: '#141018', boot: '#100e12', stain: '#4a2030', eye: '#3a1020' };

function ellipse(x: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, fill: string, line?: string) {
  x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); x.fillStyle = fill; x.fill();
  if (line) { x.strokeStyle = line; x.lineWidth = 1.5; x.stroke(); }
}
function limb(x: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, fill: string) {
  x.strokeStyle = fill; x.lineWidth = w; x.lineCap = 'round';
  x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
  x.fillStyle = fill; x.beginPath(); x.arc(x1, y1, w * 0.45, 0, Math.PI * 2); x.fill();
}
function walkPhase(frame: number): number {
  const f = frame % 4;
  return f === 0 ? 0 : f === 1 ? 1 : f === 2 ? 0 : -1;
}

function poseOf(frame: number): 'walk' | 'run' | 'tear' | 'attack' | 'hit' | 'death' | 'idle' {
  if (frame <= 3) return frame === 0 ? 'idle' : 'walk';
  if (frame <= 7) return 'run';
  if (frame <= 9) return 'tear';
  if (frame <= 11) return 'attack';
  if (frame === 12) return 'hit';
  return 'death';
}

export function drawWalkerFrame(x: CanvasRenderingContext2D, ox: number, oy: number, frame: number, pal: ZPalette, size = Z_FRAME, noLegs = false) {
  const s = size, pose = poseOf(frame), run = pose === 'run', walk = pose === 'walk' || pose === 'idle' || run;
  const tear = pose === 'tear', attack = pose === 'attack', hit = pose === 'hit', death = pose === 'death';
  const ph = walk ? walkPhase(frame) * (run ? 1.35 : 1) : 0;
  const bob = (walk && (frame % 4 === 1 || frame % 4 === 3)) ? (run ? 1.8 : 1.1) : 0;
  const cx = ox + s * 0.48, cy = oy + s * 0.5 + bob;
  const sc = s / 64;

  if (death) {
    const fall = Math.min(1, (frame - 13) / 2);
    const fx = cx + fall * 6, fy = cy + fall * 4;
    if (!noLegs) {
      limb(x, fx - 8 * sc, fy + 2 * sc, fx - 16 * sc, fy + 10 * sc, 5 * sc, pal.pants);
      limb(x, fx + 2 * sc, fy + 4 * sc, fx + 14 * sc, fy + 10 * sc, 5 * sc, pal.pants);
    }
    ellipse(x, fx, fy + 1 * sc, 11 * sc, 7 * sc, pal.shirt, pal.shirtL);
    limb(x, fx - 8 * sc, fy - 2 * sc, fx - 16 * sc, fy - 8 * sc, 4 * sc, pal.skin);
    limb(x, fx + 8 * sc, fy, fx + 16 * sc, fy - 6 * sc, 4 * sc, pal.skin);
    ellipse(x, fx + 2 * sc, fy - 6 * sc, 7 * sc, 6.5 * sc, pal.skin, pal.skinL);
    ellipse(x, fx + 2 * sc, fy - 9 * sc, 7 * sc, 3 * sc, pal.hair);
    if (frame >= 15) {
      x.globalAlpha = 0.45; x.fillStyle = pal.stain || '#6a2020';
      x.beginPath(); x.ellipse(fx, fy + 8 * sc, 16 * sc, 9 * sc, 0, 0, Math.PI * 2); x.fill(); x.globalAlpha = 1;
    }
    return;
  }

  if (noLegs) {
    // legless drag: torso low, arms pulling east-forward / sides
    const drag = walkPhase(frame) * 5;
    const ly = cy + 8 * sc;
    ellipse(x, cx - 2 * sc, ly, 10 * sc, 6.5 * sc, pal.shirt, pal.shirtL);
    if (pal.stain) { x.globalAlpha = 0.5; ellipse(x, cx - 8 * sc, ly + 4 * sc, 5 * sc, 3 * sc, pal.stain); x.globalAlpha = 1; }
    const pull = attack || tear ? 10 : 4;
    limb(x, cx + 2 * sc, ly - 7 * sc, cx + (8 + pull) * sc, ly - 8 * sc + drag, 4 * sc, pal.skin);
    limb(x, cx + 2 * sc, ly + 7 * sc, cx + (8 + pull) * sc, ly + 8 * sc - drag, 4 * sc, pal.skin);
    const hx = cx + 9 * sc, hy = ly - 1 * sc + (hit ? 2 : 0);
    ellipse(x, hx, hy, 6.4 * sc, 6 * sc, pal.skin, pal.skinL);
    ellipse(x, hx - 1 * sc, hy - 3 * sc, 5.8 * sc, 2.8 * sc, pal.hair);
    x.fillStyle = pal.eye || '#3a1010';
    x.beginPath(); x.arc(hx + 2.6 * sc, hy - 1.3 * sc, 1.15 * sc, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(hx + 2.6 * sc, hy + 2 * sc, 1.15 * sc, 0, Math.PI * 2); x.fill();
    return;
  }

  const leg = ph * (run ? 12 : 9);
  const hipX = cx - 6 * sc, hipY = cy + 2 * sc;
  if (!hit) {
    limb(x, hipX, hipY, hipX - 7 * sc, hipY + (9 + Math.min(0, -leg * 0.15)) * sc, 5.5 * sc, pal.pants);
    x.fillStyle = pal.boot; x.beginPath(); x.arc(hipX - 7 * sc, hipY + 10 * sc, 2.4 * sc, 0, Math.PI * 2); x.fill();
    limb(x, hipX, hipY, hipX - 7 * sc, hipY + (-9 + Math.min(0, leg * 0.15)) * sc, 5.5 * sc, pal.pants);
    x.fillStyle = pal.boot; x.beginPath(); x.arc(hipX - 7 * sc, hipY - 10 * sc, 2.4 * sc, 0, Math.PI * 2); x.fill();
    if (walk && ph) limb(x, hipX, hipY, hipX + 2 * sc, hipY + (ph > 0 ? 8 : -8) * sc, 5 * sc, pal.pants);
  } else {
    limb(x, hipX, hipY, hipX - 6 * sc, hipY + 8 * sc, 5.5 * sc, pal.pants);
    limb(x, hipX, hipY, hipX - 6 * sc, hipY - 8 * sc, 5.5 * sc, pal.pants);
  }

  ellipse(x, cx, cy, 11 * sc, 8.5 * sc, pal.shirt, pal.shirtL);
  ellipse(x, cx - 1 * sc, cy, 8 * sc, 10 * sc, pal.shirt, pal.shirtL);
  if (pal.stain) { x.globalAlpha = 0.4; ellipse(x, cx + 2 * sc, cy + 3 * sc, 4 * sc, 3 * sc, pal.stain); x.globalAlpha = 1; }

  const shY = 9 * sc, shX = cx + 2 * sc;
  let lArm = -ph * 8 * sc, rArm = ph * 8 * sc, lFwd = -2 * sc, rFwd = -2 * sc;
  if (attack) { lArm = 4 * sc; rArm = -6 * sc; lFwd = 12 * sc; rFwd = 14 * sc; }
  if (tear) { lArm = -6 * sc; rArm = 6 * sc; lFwd = 8 * sc; rFwd = 9 * sc; }
  if (hit) { lArm = 6 * sc; rArm = -6 * sc; lFwd = -4 * sc; rFwd = -4 * sc; }
  limb(x, shX, cy - shY, shX + lFwd, cy - shY + lArm, 4.2 * sc, pal.skin);
  limb(x, shX, cy + shY, shX + rFwd, cy + shY + rArm, 4.2 * sc, pal.skin);

  const hx = cx + 10 * sc, hy = cy - 1 * sc + (hit ? 2 * sc : 0);
  ellipse(x, hx, hy, 7.0 * sc, 6.6 * sc, pal.skin, pal.skinL);
  ellipse(x, hx - 1 * sc, hy - 3.4 * sc, 6.4 * sc, 3.0 * sc, pal.hair);
  x.fillStyle = pal.eye || '#3a1010';
  x.beginPath(); x.arc(hx + 2.8 * sc, hy - 1.4 * sc, 1.2 * sc, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc(hx + 2.8 * sc, hy + 2.1 * sc, 1.2 * sc, 0, Math.PI * 2); x.fill();
}

export function drawDogFrame(x: CanvasRenderingContext2D, ox: number, oy: number, frame: number, size = Z_DOG) {
  const s = size, pose = poseOf(frame), leap = pose === 'attack', death = pose === 'death', hit = pose === 'hit';
  const ph = walkPhase(frame);
  const cx = ox + s * 0.46, cy = oy + s * 0.52 + (leap ? -4 : 0);
  const sc = s / 64;
  const body = '#6a3a88', line = '#2a1438', legC = '#3a2050', ear = '#2a1838';
  if (death) {
    ellipse(x, cx, cy + 4 * sc, 14 * sc, 6 * sc, body, line);
    ellipse(x, cx + 12 * sc, cy + 2 * sc, 6 * sc, 5 * sc, body, line);
    return;
  }
  // 4-leg run, body along east
  ellipse(x, cx, cy, 13 * sc, 6.5 * sc, body, line);
  const swing = ph * 7 * sc * (pose === 'run' ? 1.3 : 1);
  const hy0 = cy + 5 * sc;
  limb(x, cx - 8 * sc, hy0, cx - 10 * sc, hy0 + 7 * sc + swing, 3 * sc, legC);
  limb(x, cx - 4 * sc, hy0, cx - 2 * sc, hy0 + 7 * sc - swing, 3 * sc, legC);
  limb(x, cx + 4 * sc, hy0, cx + 2 * sc, hy0 + 7 * sc + swing * 0.8, 3 * sc, legC);
  limb(x, cx + 8 * sc, hy0, cx + 10 * sc, hy0 + 7 * sc - swing * 0.8, 3 * sc, legC);
  const hx = cx + 14 * sc + (leap ? 4 * sc : 0), hy = cy - (leap ? 2 : 0) * sc + (hit ? 2 * sc : 0);
  ellipse(x, hx, hy, 6 * sc, 4.8 * sc, body, line);
  limb(x, hx - 2 * sc, hy - 4 * sc, hx - 4 * sc, hy - 9 * sc, 2.2 * sc, ear);
  limb(x, hx + 1 * sc, hy - 4 * sc, hx + 2 * sc, hy - 8 * sc, 2.2 * sc, ear);
  x.fillStyle = '#f0e8ff'; x.beginPath(); x.arc(hx + 3 * sc, hy - 0.5 * sc, 1.1 * sc, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#1a0818'; x.beginPath(); x.arc(hx + 3.3 * sc, hy - 0.5 * sc, 0.6 * sc, 0, Math.PI * 2); x.fill();
  // snout east
  ellipse(x, hx + 5 * sc, hy + 1 * sc, 3.2 * sc, 2.2 * sc, '#5a2e70', line);
}

export const ZOMBIE_ANIMS: Record<string, { frames: number[]; fps: number; loop?: boolean }> = {
  idle: { frames: [0], fps: 1 },
  walk: { frames: [0, 1, 2, 3], fps: 6, loop: true },
  run: { frames: [4, 5, 6, 7], fps: 10, loop: true },
  sprint: { frames: [4, 5, 6, 7], fps: 14, loop: true },
  tear: { frames: [8, 9], fps: 5, loop: true },
  attack: { frames: [10, 11], fps: 10 },
  hit: { frames: [12], fps: 8 },
  death: { frames: [13, 14, 15], fps: 8 }
};

export const CRAWLER_ANIMS: Record<string, { frames: number[]; fps: number; loop?: boolean }> = {
  ...ZOMBIE_ANIMS,
  walk: { frames: [0, 1, 2, 3], fps: 5, loop: true },
  run: { frames: [0, 1, 2, 3], fps: 6, loop: true },
  sprint: { frames: [0, 1, 2, 3], fps: 6, loop: true }
};

function sheetFor(draw: (x: CanvasRenderingContext2D, ox: number, oy: number, i: number) => void, size: number, frames = Z_FRAMES): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size * frames; c.height = size;
  const x = c.getContext('2d')!;
  for (let i = 0; i < frames; i++) draw(x, i * size, 0, i);
  return c;
}

export function registerZombieSheet(scene: Phaser.Scene, key: string, kind: 'walker' | 'walker_b' | 'walker_c' | 'crawler' | 'gremlin' | 'brute' | 'skitter') {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  let canvas: HTMLCanvasElement;
  const size = kind === 'brute' ? Z_BRUTE : Z_FRAME;
  if (kind === 'skitter') canvas = sheetFor((x, ox, oy, i) => drawDogFrame(x, ox, oy, i, size), size);
  else if (kind === 'crawler' || kind === 'gremlin') {
    const pal = kind === 'gremlin' ? GREMLIN_PAL : CRAWLER_PAL;
    canvas = sheetFor((x, ox, oy, i) => drawWalkerFrame(x, ox, oy, i, pal, size, true), size);
  } else if (kind === 'brute') canvas = sheetFor((x, ox, oy, i) => drawWalkerFrame(x, ox, oy, i, BRUTE_PAL, size, false), size);
  else {
    const pal = kind === 'walker_b' ? WALKER_PALETTES[1] : kind === 'walker_c' ? WALKER_PALETTES[2] : WALKER_PALETTES[0];
    canvas = sheetFor((x, ox, oy, i) => drawWalkerFrame(x, ox, oy, i, pal, size, false), size);
  }
  scene.textures.addCanvas(key, canvas);
  const tex = scene.textures.get(key);
  for (let i = 0, x = 0; i < Z_FRAMES; i++, x++) tex.add(i, 0, i * size, 0, size, size);
  const anims = (kind === 'crawler' || kind === 'gremlin') ? CRAWLER_ANIMS : ZOMBIE_ANIMS;
  for (const [name, a] of Object.entries(anims)) {
    const animKey = key + ':' + name;
    if (scene.anims.exists(animKey)) scene.anims.remove(animKey);
    scene.anims.create({ key: animKey, frames: a.frames.map(fr => ({ key, frame: fr })), frameRate: a.fps, repeat: a.loop ? -1 : 0 });
  }
}

export const ZOMBIE_SHEET_KEYS = ['zombie_walker', 'zombie_walker_b', 'zombie_walker_c', 'zombie_crawler', 'zombie_gremlin', 'zombie_brute', 'zombie_skitter'] as const;
export function registerAllZombieSheets(scene: Phaser.Scene) {
  const map: Record<string, Parameters<typeof registerZombieSheet>[2]> = {
    zombie_walker: 'walker', zombie_walker_b: 'walker_b', zombie_walker_c: 'walker_c',
    zombie_crawler: 'crawler', zombie_gremlin: 'gremlin', zombie_brute: 'brute', zombie_skitter: 'skitter'
  };
  for (const [key, kind] of Object.entries(map)) registerZombieSheet(scene, key, kind);
}
