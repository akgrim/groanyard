/* Custom gun PNGs and generated held-weapon silhouettes, sized by class. */
import Phaser from 'phaser';
import { WeaponDef } from '../sim';
import { GUN_GROUPS } from '../sim/weapons';

export const gunTexKey = (id: string) => 'gun:' + id;
export const holdTexKey = (id: string, hasSprite: boolean, cls: GunClass) => hasSprite ? gunTexKey(id) : 'gunhold:' + cls;

export type GunClass = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'lmg' | 'sniper' | 'launcher' | 'wonder' | 'special';

const GROUP_CLASS: Record<string, GunClass> = {
  Pistols: 'pistol', Rifles: 'rifle', SMGs: 'smg', Shotguns: 'shotgun',
  'Machine guns': 'lmg', 'Rifles, long': 'sniper', Special: 'special', 'Wonder weapons': 'wonder'
};

export function gunClass(id: string, def?: WeaponDef | null): GunClass {
  if (id === 'china_lake' || id === 'm72_law') return 'launcher';
  for (const g of GUN_GROUPS) if (g.ids.includes(id) && GROUP_CLASS[g.title]) return GROUP_CLASS[g.title];
  const snd = def?.snd;
  if (snd === 'pistol') return 'pistol';
  if (snd === 'smg') return 'smg';
  if (snd === 'shotgun') return 'shotgun';
  if (snd === 'lmg') return 'lmg';
  if (snd === 'boom') return 'launcher';
  if (snd === 'zap') return 'wonder';
  if (snd === 'rifle') return 'rifle';
  if ((def?.pellets || 1) > 1) return 'shotgun';
  return 'rifle';
}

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
