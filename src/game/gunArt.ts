/* Custom gun PNGs and generated held-weapon silhouettes, sized by class. */
import Phaser from 'phaser';
import { WeaponDef } from '../sim';

export const gunTexKey = (id: string) => 'gun:' + id;
export const holdTexKey = (id: string, hasSprite: boolean, cls: GunClass) => hasSprite ? gunTexKey(id) : 'gunhold:' + cls;

import { GunClass, gunClass } from './gunClass';
import { gunCanvas, gunGeom, specFor, heldLength, SHEET_W, SHEET_H } from './gunSheet';
export type { GunClass } from './gunClass';
export { gunClass } from './gunClass';

export interface HeldLayout {
  hands: 1 | 2; w: number; h: number; hold: number; side: number; barrel: number; recoil: number;
}

export function heldLayout(cls: GunClass): HeldLayout {
  switch (cls) {
    case 'pistol': return { hands: 1, w: 18, h: 8, hold: 12, side: 7, barrel: 16, recoil: 5 };
    case 'smg': return { hands: 2, w: 24, h: 9, hold: 14, side: 3, barrel: 20, recoil: 4 };
    case 'rifle': return { hands: 2, w: 30, h: 9, hold: 16, side: 2, barrel: 26, recoil: 6 };
    case 'shotgun': return { hands: 2, w: 26, h: 10, hold: 15, side: 2, barrel: 22, recoil: 8 };
    case 'lmg': return { hands: 2, w: 32, h: 11, hold: 16, side: 2, barrel: 26, recoil: 5 };
    case 'sniper': return { hands: 2, w: 36, h: 8, hold: 16, side: 2, barrel: 30, recoil: 8 };
    case 'launcher': return { hands: 2, w: 22, h: 12, hold: 14, side: 3, barrel: 18, recoil: 10 };
    case 'wonder': return { hands: 1, w: 22, h: 11, hold: 13, side: 5, barrel: 18, recoil: 4 };
    default: return { hands: 2, w: 22, h: 8, hold: 14, side: 3, barrel: 18, recoil: 3 };
  }
}

/** How to place the held sprite and where the muzzle sits, given aim and pose timers. */
export function heldPose(ang: number, cls: GunClass, firedT: number, reloadT: number) {
  const L = heldLayout(cls);
  const rec = Math.min(1, Math.max(0, firedT / 0.1)) * L.recoil;
  const reload = reloadT > 0;
  const tilt = reload ? -0.45 * Math.sin(Math.min(reloadT, 1.2) * 7) : 0;
  const pull = reload ? 3.5 : 0;
  const dist = L.hold - rec - pull;
  const side = L.hands === 1 ? L.side : L.side;
  const hx = Math.cos(ang) * dist + Math.cos(ang + Math.PI / 2) * side;
  const hy = Math.sin(ang) * dist + Math.sin(ang + Math.PI / 2) * side;
  const rot = ang + tilt;
  const bx = hx + Math.cos(rot) * (L.barrel * 0.5);
  const by = hy + Math.sin(rot) * (L.barrel * 0.5);
  return { hx, hy, rot, bx, by, w: L.w, h: L.h, recoil: rec };
}

export function drawGunSilhouette(x: CanvasRenderingContext2D, cls: GunClass, w = 48, h = 24) {
  x.clearRect(0, 0, w, h);
  const y = h / 2, body = '#2a2c2e', edge = '#0c0d0e', hi = '#6a7076';
  x.lineCap = 'round'; x.lineJoin = 'round';
  const stock = (len: number) => { x.fillStyle = '#3a2a20'; x.fillRect(2, y - 3, len, 6); };
  const barrel = (x0: number, thick: number, len: number, col = body) => {
    x.fillStyle = col; x.fillRect(x0, y - thick / 2, len, thick);
    x.fillStyle = hi; x.fillRect(x0, y - thick / 2, len, 1.5);
  };
  if (cls === 'pistol') {
    x.fillStyle = body; x.fillRect(10, y - 3, 28, 6);
    x.fillStyle = edge; x.fillRect(12, y + 2, 5, 8); // grip
    barrel(34, 3, 10);
  } else if (cls === 'smg') {
    stock(8); barrel(8, 6, 28); barrel(34, 3, 10); x.fillStyle = edge; x.fillRect(16, y + 2, 5, 7);
  } else if (cls === 'rifle') {
    stock(12); barrel(10, 5, 26); barrel(34, 3, 12); x.fillStyle = edge; x.fillRect(18, y + 2, 5, 6);
  } else if (cls === 'shotgun') {
    stock(12); barrel(10, 7, 24); barrel(32, 5, 12); x.fillStyle = edge; x.fillRect(18, y + 3, 5, 6);
  } else if (cls === 'lmg') {
    stock(10); barrel(8, 8, 28); barrel(34, 4, 12); x.fillStyle = '#444'; x.fillRect(14, y - 12, 10, 6); // box mag
  } else if (cls === 'sniper') {
    stock(12); barrel(10, 4, 28); barrel(36, 2.5, 10);
    x.fillStyle = '#222'; x.fillRect(20, y - 7, 12, 3); // scope
  } else if (cls === 'launcher') {
    x.fillStyle = body; x.fillRect(8, y - 6, 32, 12); x.fillStyle = hi; x.fillRect(8, y - 6, 32, 2);
    x.fillStyle = edge; x.beginPath(); x.arc(40, y, 6, 0, Math.PI * 2); x.fill();
  } else if (cls === 'wonder') {
    x.fillStyle = '#3a2060'; x.fillRect(12, y - 4, 20, 8);
    x.fillStyle = '#7ee04a'; x.beginPath(); x.arc(36, y, 6, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#c58bff'; x.fillRect(32, y - 2, 12, 4);
    x.fillStyle = edge; x.fillRect(14, y + 3, 5, 7);
  } else {
    stock(10); barrel(10, 5, 22); barrel(30, 3, 10);
  }
}

export function loadGunTextures(scene: Phaser.Scene, guns: Record<string, WeaponDef>): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const [id, d] of Object.entries(guns || {})) {
    if (!d || typeof d.sprite !== 'string' || !d.sprite) continue;
    const key = gunTexKey(id);
    if (scene.textures.exists(key)) continue;
    jobs.push(new Promise(res => {
      const im = new Image();
      im.onload = () => { try { if (!scene.textures.exists(key)) scene.textures.addImage(key, im); } catch { /* already added */ } res(); };
      im.onerror = () => res();
      im.src = d.sprite!;
    }));
  }
  return Promise.all(jobs).then(() => undefined);
}

export function ensureHoldTextures(scene: Phaser.Scene, guns: Record<string, WeaponDef>): Promise<void> {
  return loadGunTextures(scene, guns).then(() => {
    const classes: GunClass[] = ['pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'sniper', 'launcher', 'wonder', 'special'];
    for (const cls of classes) {
      const key = 'gunhold:' + cls;
      if (scene.textures.exists(key)) continue;
      const c = document.createElement('canvas'); c.width = 48; c.height = 24;
      drawGunSilhouette(c.getContext('2d')!, cls);
      scene.textures.addCanvas(key, c);
    }
  });
}

export function hasGunTex(scene: Phaser.Scene, id: string) { return scene.textures.exists(gunTexKey(id)); }

export function holdKeyFor(scene: Phaser.Scene, id: string, def?: WeaponDef | null) {
  const cls = gunClass(id, def);
  return hasGunTex(scene, id) ? gunTexKey(id) : 'gunhold:' + cls;
}

/* ---------- per-gun sprite sheet (gunSheet.ts) as the held gun ---------- */
export const sheetKey = (id: string, cls: GunClass, pap: boolean) => `gs:${id}:${pap ? ':pap' : ''}`;
export function ensureSheetTexture(scene: Phaser.Scene, id: string, cls: GunClass, pap: boolean): string {
  const key = sheetKey(id, cls, pap);
  if (!scene.textures.exists(key)) scene.textures.addCanvas(key, gunCanvas(id, cls, pap, true));
  return key;
}
export interface HeldPlace {
  /** hand anchor (the grip point) relative to the player centre */ hx: number; hy: number; rot: number; flipY: boolean;
  /** sprite origin (grip point as a fraction of the sprite) */ ox: number; oy: number; dw: number; dh: number;
  /** muzzle relative to the player centre */ bx: number; by: number; firedRec: number;
}
/** Where the gun sits in the hands and where its muzzle is, for any aim angle. Pure (no Phaser): used by the scene and the tests. */
export function heldPlace(id: string, cls: GunClass, ang: number, firedT: number, reloadT: number): HeldPlace {
  const spec = specFor(id, cls), geo = gunGeom(spec), L = heldLayout(cls), k = heldLength(spec) / spec.len;
  const rec = Math.min(1, Math.max(0, firedT / 0.1)) * L.recoil * 0.6;
  const reload = reloadT > 0, tilt = reload ? -0.45 * Math.sin(Math.min(reloadT, 1.2) * 7) : 0, pull = reload ? 3 : 0;
  const flipY = Math.cos(ang) < 0, rot = ang + (flipY ? -tilt : tilt);
  const fwd = 8 - rec - pull, side = flipY ? -5.5 : 5.5;                         // right hand a little to the player's right
  const hx = Math.cos(ang) * fwd + Math.cos(ang + Math.PI / 2) * side, hy = Math.sin(ang) * fwd + Math.sin(ang + Math.PI / 2) * side;
  const gyF = flipY ? SHEET_H - geo.gy : geo.gy, myF = flipY ? SHEET_H - geo.my : geo.my;
  const lx = (geo.mx - geo.gx) * k, ly = (myF - gyF) * k;
  return { hx, hy, rot, flipY, ox: geo.gx / SHEET_W, oy: gyF / SHEET_H, dw: SHEET_W * k, dh: SHEET_H * k,
    bx: hx + Math.cos(rot) * lx - Math.sin(rot) * ly, by: hy + Math.sin(rot) * lx + Math.cos(rot) * ly, firedRec: rec };
}

/** Wall plaque / pickup picture: the gun cropped to its own length. Returns the texture key and a display size that fits `maxW` x `maxH`. */
export function ensurePlaqueTexture(scene: Phaser.Scene, id: string, cls: GunClass, maxW: number, maxH: number): { key: string; w: number; h: number } {
  const spec = specFor(id, cls), gw = Math.min(SHEET_W - 2, spec.len + 8), gh = SHEET_H - 4, key = `gp:${id}:${cls}`;
  if (!scene.textures.exists(key)) { const c = document.createElement('canvas'); c.width = gw; c.height = gh; c.getContext('2d')!.drawImage(gunCanvas(id, cls, false), 2, 2, gw, gh, 0, 0, gw, gh); scene.textures.addCanvas(key, c); }
  const s = Math.min(maxW / gw, maxH / gh);
  return { key, w: gw * s, h: gh * s };
}
