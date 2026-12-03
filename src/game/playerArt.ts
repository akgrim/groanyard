/* Top-down player placeholder: head, shoulders, arms, legs, plus a short walk cycle.
   Faces RIGHT (east). The game rotates the sprite to the aim direction.
   Used when a real sheet is missing; the Starter Pack ships the same poses as a PNG. */
import Phaser from 'phaser';

export const PLAYER_FRAME = 64;
export const PLAYER_FRAMES = 9; // idle, walk 1-4, shoot, reload 1-2, down

export type PlayerPose = 'idle' | 'walk' | 'shoot' | 'reload' | 'down';

export function poseForFrame(i: number): PlayerPose {
  if (i <= 0) return 'idle';
  if (i <= 4) return 'walk';
  if (i === 5) return 'shoot';
  if (i === 6 || i === 7) return 'reload';
  return 'down';
}

/** Walk-cycle phase in -1..1 for frames 1-4 (0, 1, 0, -1). */
export function walkPhase(frame: number): number {
  return frame === 1 ? 0 : frame === 2 ? 1 : frame === 3 ? 0 : frame === 4 ? -1 : 0;
}

const SKIN = '#e0b089', SKIN_L = '#5a3a28', SHIRT = '#3d7cae', SHIRT_L = '#1d3b50';
const PANTS = '#2a3a4a', PANTS_L = '#121820', HAIR = '#2b1c14', BOOT = '#1a1410';

function ellipse(x: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, fill: string, line?: string) {
  x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); x.fillStyle = fill; x.fill();
  if (line) { x.strokeStyle = line; x.lineWidth = 1.5; x.stroke(); }
}
function limb(x: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, fill: string, cap = true) {
  x.strokeStyle = fill; x.lineWidth = w; x.lineCap = 'round';
  x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
  if (cap) { x.fillStyle = fill; x.beginPath(); x.arc(x1, y1, w * 0.45, 0, Math.PI * 2); x.fill(); }
}

/** Draw one 64×64 frame into a 2d context at (ox, oy). */
export function drawPlayerFrame(x: CanvasRenderingContext2D, ox: number, oy: number, frame: number, size = PLAYER_FRAME) {
  const s = size, pose = poseForFrame(frame);
  const down = pose === 'down';
  const walk = pose === 'walk';
  const shoot = pose === 'shoot';
  const reload = pose === 'reload';
  const ph = walkPhase(frame);
  const bob = walk ? (frame === 2 || frame === 4 ? 1.2 : 0) : 0;
  const cx = ox + s * 0.48, cy = oy + s * 0.5 + bob;

  if (down) {
    // collapsed on the ground, still readable as a person
    limb(x, cx - 10, cy + 2, cx - 18, cy + 10, 5, PANTS);
    limb(x, cx + 2, cy + 4, cx + 14, cy + 10, 5, PANTS);
    ellipse(x, cx, cy + 1, 11, 7, SHIRT, SHIRT_L);
    limb(x, cx - 8, cy - 2, cx - 16, cy - 8, 4, SKIN);
    limb(x, cx + 8, cy, cx + 16, cy - 6, 4, SKIN);
    ellipse(x, cx + 2, cy - 6, 7, 6.5, SKIN, SKIN_L);
    ellipse(x, cx + 2, cy - 9, 7, 3, HAIR);
    return;
  }

  // legs (rear / west of torso), swing along the north-south axis
  const leg = ph * 9;
  const hipX = cx - 6, hipY = cy + 2;
  limb(x, hipX, hipY, hipX - 7, hipY + 9 + Math.min(0, -leg * 0.15), 5.5, PANTS);
  x.fillStyle = BOOT; x.beginPath(); x.arc(hipX - 7, hipY + 10, 2.4, 0, Math.PI * 2); x.fill();
  limb(x, hipX, hipY, hipX - 7, hipY - 9 + Math.min(0, leg * 0.15), 5.5, PANTS);
  x.fillStyle = BOOT; x.beginPath(); x.arc(hipX - 7, hipY - 10, 2.4, 0, Math.PI * 2); x.fill();
  // slight foreshortening: the "forward" leg is a bit longer on the east
  if (walk) {
    const fwd = ph > 0 ? 1 : ph < 0 ? -1 : 0;
    if (fwd) limb(x, hipX, hipY, hipX + 2, hipY + fwd * 8, 5, PANTS);
  }

  // shoulders + torso
  ellipse(x, cx, cy, 11, 8.5, SHIRT, SHIRT_L);
  ellipse(x, cx - 1, cy, 8, 10, SHIRT, SHIRT_L);

  // arms: opposite swing to legs; shoot puts both forward; reload tucks the right arm
  const shY = 9, shX = cx + 2;
  let lArm = -ph * 8, rArm = ph * 8;
  let lFwd = -2, rFwd = -2;
  if (shoot) { lArm = 3; rArm = -3; lFwd = 11; rFwd = 13; }
  if (reload) {
    const tug = frame === 7 ? 1 : 0.4;
    lArm = 4; rArm = -10 * tug; lFwd = 6; rFwd = -4 - 4 * tug;
  }
  limb(x, shX, cy - shY, shX + lFwd, cy - shY + lArm - 1, 4.2, SKIN);
  limb(x, shX, cy + shY, shX + rFwd, cy + shY + rArm + 1, 4.2, SKIN);

  // head (front / east) sitting on the shoulders
  const hx = cx + 10, hy = cy - 1;
  ellipse(x, hx, hy, 7.2, 6.8, SKIN, SKIN_L);
  ellipse(x, hx - 1, hy - 3.5, 6.5, 3.2, HAIR);
  // eyes looking east
  x.fillStyle = '#1a1410';
  x.beginPath(); x.arc(hx + 3, hy - 1.5, 1.2, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.arc(hx + 3, hy + 2.2, 1.2, 0, Math.PI * 2); x.fill();
}

export function makePlayerSheet(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = PLAYER_FRAME * PLAYER_FRAMES; c.height = PLAYER_FRAME;
  const x = c.getContext('2d')!;
  for (let i = 0; i < PLAYER_FRAMES; i++) drawPlayerFrame(x, i * PLAYER_FRAME, 0, i);
  return c;
}

export const PLAYER_ANIMS: Record<string, { frames: number[]; fps: number; loop?: boolean }> = {
  idle: { frames: [0], fps: 1 },
  walk: { frames: [1, 2, 3, 4], fps: 10, loop: true },
  shoot: { frames: [5], fps: 12 },
  reload: { frames: [6, 7], fps: 6, loop: true },
  down: { frames: [8], fps: 1 }
};

export function registerPlayerSheet(scene: Phaser.Scene, key = 'player') {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const c = makePlayerSheet();
  scene.textures.addCanvas(key, c);
  const tex = scene.textures.get(key);
  let i = 0;
  for (let x = 0; x < PLAYER_FRAMES; x++, i++) tex.add(i, 0, x * PLAYER_FRAME, 0, PLAYER_FRAME, PLAYER_FRAME);
  for (const [name, a] of Object.entries(PLAYER_ANIMS)) {
    const animKey = key + ':' + name;
    if (scene.anims.exists(animKey)) scene.anims.remove(animKey);
    scene.anims.create({ key: animKey, frames: a.frames.map(fr => ({ key, frame: fr })), frameRate: a.fps, repeat: a.loop ? -1 : 0 });
  }
}
