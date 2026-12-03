/* Original side-profile art for every gun (drawn in code, no copied art), facing right, with a Pack-a-Punch variant
   (violet metal + glow) for each. One spec per gun gives the picture, the grip point (where the hand holds it) and the
   muzzle point (where the flash and the tracer start), so the same numbers drive the HUD image, the held gun and the shots. */
import { GunClass } from './gunClass';

export const SHEET_W = 128, SHEET_H = 40, CY = 20;
export type MagKind = 'box' | 'curve' | 'drum' | 'tube' | 'banana' | 'none';
export interface GunSpec {
  cls: GunClass; len: number; stock?: 'wood' | 'poly' | 'wire' | 'bull' | 'none'; rh?: number; rec?: number; hand?: number; bt?: number;
  mag?: [MagKind, number, number]; sight?: 'iron' | 'scope' | 'carry' | 'rear' | 'none'; mz?: 'brake' | 'supp' | 'flash' | 'none'; wood?: boolean;
  grip?: number; two?: boolean; extra?: 'revolver' | 'raygum' | 'thunder' | 'waffe' | 'growl' | 'crossbow' | 'bknife' | 'chinalake' | 'law' | 'pistol';
}
/** Real firearm names are fine; the pictures are our own simple drawings. */
export const GUN_SPECS: Record<string, GunSpec> = {
  m1911: { cls: 'pistol', len: 50, extra: 'pistol', mag: ['box', 16, 9] },
  python: { cls: 'pistol', len: 60, extra: 'revolver' },
  cz75: { cls: 'pistol', len: 54, extra: 'pistol', mag: ['box', 18, 10], mz: 'brake' },
  m14: { cls: 'rifle', len: 116, stock: 'wood', rh: 7, rec: 30, hand: 24, bt: 3, wood: true, mag: ['box', 44, 8], sight: 'rear', two: true },
  m16: { cls: 'rifle', len: 114, stock: 'poly', rh: 8, rec: 32, hand: 24, bt: 3, mag: ['box', 50, 11], sight: 'carry', mz: 'flash', two: true },
  commando: { cls: 'rifle', len: 98, stock: 'wire', rh: 8, rec: 30, hand: 18, bt: 3, mag: ['curve', 48, 12], sight: 'rear', mz: 'flash', two: true },
  famas: { cls: 'rifle', len: 92, stock: 'bull', rh: 10, rec: 52, hand: 8, bt: 3, mag: ['box', 52, 10], sight: 'carry', two: true },
  aug: { cls: 'rifle', len: 90, stock: 'bull', rh: 10, rec: 54, hand: 10, bt: 3, mag: ['box', 58, 10], sight: 'scope', two: true },
  galil: { cls: 'rifle', len: 108, stock: 'wire', rh: 8, rec: 30, hand: 24, bt: 3, mag: ['curve', 50, 12], sight: 'rear', mz: 'flash', two: true },
  fnfal: { cls: 'rifle', len: 112, stock: 'poly', rh: 8, rec: 34, hand: 24, bt: 3.2, mag: ['box', 48, 11], sight: 'carry', mz: 'flash', two: true },
  g11: { cls: 'rifle', len: 80, stock: 'bull', rh: 14, rec: 70, hand: 0, bt: 3, sight: 'scope', two: true },
  enfield: { cls: 'rifle', len: 118, stock: 'wood', rh: 6, rec: 28, hand: 34, bt: 3, wood: true, mag: ['box', 40, 6], sight: 'rear', two: true },
  mp5k: { cls: 'smg', len: 58, stock: 'none', rh: 7, rec: 24, hand: 10, bt: 3, mag: ['curve', 28, 14], sight: 'rear', two: true },
  ak74u: { cls: 'smg', len: 66, stock: 'wire', rh: 8, rec: 24, hand: 14, bt: 3, wood: true, mag: ['curve', 32, 14], sight: 'rear', mz: 'brake', two: true },
  mpl: { cls: 'smg', len: 60, stock: 'wire', rh: 8, rec: 34, hand: 4, bt: 3, mag: ['box', 40, 13], mz: 'brake', two: true },
  pm63: { cls: 'smg', len: 54, stock: 'wire', rh: 8, rec: 30, hand: 6, bt: 3, mag: ['box', 32, 10], two: true },
  spectre: { cls: 'smg', len: 62, stock: 'wire', rh: 9, rec: 34, hand: 6, bt: 3, mag: ['drum', 30, 11], two: true },
  kiparis: { cls: 'smg', len: 56, stock: 'wire', rh: 8, rec: 30, hand: 6, bt: 3, mz: 'supp', mag: ['box', 30, 12], two: true },
  olympia: { cls: 'shotgun', len: 92, stock: 'wood', rh: 6, rec: 14, hand: 0, bt: 4.5, wood: true, mag: ['none', 0, 0], extra: undefined, two: true },
  stakeout: { cls: 'shotgun', len: 78, stock: 'poly', rh: 6, rec: 14, hand: 16, bt: 5.5, mag: ['tube', 30, 5], two: true },
  spas12: { cls: 'shotgun', len: 102, stock: 'wire', rh: 8, rec: 24, hand: 28, bt: 4.5, mag: ['tube', 40, 4], sight: 'carry', two: true },
  hs10: { cls: 'shotgun', len: 96, stock: 'poly', rh: 8, rec: 22, hand: 18, bt: 5, mag: ['drum', 56, 9], mz: 'brake', two: true },
  hk21: { cls: 'lmg', len: 112, stock: 'poly', rh: 10, rec: 38, hand: 20, bt: 3.5, mag: ['box', 52, 14], sight: 'rear', mz: 'flash', two: true },
  rpk: { cls: 'lmg', len: 118, stock: 'wood', rh: 8, rec: 34, hand: 28, bt: 3.5, wood: true, mag: ['drum', 52, 12], sight: 'rear', mz: 'brake', two: true },
  stoner63: { cls: 'lmg', len: 110, stock: 'poly', rh: 10, rec: 36, hand: 24, bt: 3.5, mag: ['box', 46, 16], sight: 'carry', mz: 'flash', two: true },
  dragunov: { cls: 'sniper', len: 118, stock: 'wood', rh: 6, rec: 26, hand: 30, bt: 3, wood: true, mag: ['box', 44, 7], sight: 'scope', mz: 'flash', two: true },
  l96a1: { cls: 'sniper', len: 120, stock: 'poly', rh: 6, rec: 26, hand: 20, bt: 3.2, mag: ['box', 46, 6], sight: 'scope', mz: 'supp', two: true },
  china_lake: { cls: 'launcher', len: 90, stock: 'wood', rh: 8, rec: 24, hand: 20, bt: 6, wood: true, extra: 'chinalake', two: true },
  m72_law: { cls: 'launcher', len: 112, rh: 10, extra: 'law', two: true },
  crossbow: { cls: 'special', len: 84, extra: 'crossbow', two: true },
  ballistic_knife: { cls: 'special', len: 60, extra: 'bknife' },
  raygum: { cls: 'wonder', len: 62, extra: 'raygum' },
  thundergunk: { cls: 'wonder', len: 82, extra: 'thunder', two: true },
  wunderwaffle: { cls: 'wonder', len: 84, extra: 'waffe', two: true },
  winters_growl: { cls: 'wonder', len: 78, extra: 'growl', two: true }
};
/** Used for custom-map guns with no picture of their own: a plain gun of the right class. */
export const CLASS_SPECS: Record<GunClass, GunSpec> = {
  pistol: GUN_SPECS.m1911, smg: GUN_SPECS.mp5k, rifle: GUN_SPECS.m16, shotgun: GUN_SPECS.spas12, lmg: GUN_SPECS.hk21,
  sniper: GUN_SPECS.l96a1, launcher: GUN_SPECS.m72_law, wonder: GUN_SPECS.raygum, special: GUN_SPECS.crossbow
};
export const specFor = (id: string, cls: GunClass): GunSpec => GUN_SPECS[id] || CLASS_SPECS[cls];

interface Pal { body: string; mid: string; hi: string; dark: string; wood: string; woodL: string; accent: string; glow: string; hand: string; handD: string }
const PAL: Pal = { body: '#3a4046', mid: '#555c63', hi: '#9aa2a8', dark: '#1c2024', wood: '#7a4a28', woodL: '#a2683a', accent: '#c8a050', glow: '#ffd070', hand: '#d9b48a', handD: '#4a3220' };
const PAP: Pal = { body: '#3a2668', mid: '#5a3a9c', hi: '#d4a8ff', dark: '#160c30', wood: '#6a3aa8', woodL: '#a070e0', accent: '#ffd36a', glow: '#e6b8ff', hand: '#e6c8a8', handD: '#4a3220' };

export interface GunGeom { len: number; gx: number; gy: number; mx: number; my: number; fx: number; fy: number; two: boolean }
/** Sizes in the 128x40 sprite plus the grip (rear hand), fore-hand and muzzle points, all in sprite pixels. Pure: also used by tests. */
export function gunGeom(spec: GunSpec): GunGeom {
  const x0 = 4, xEnd = x0 + spec.len, rh = spec.rh || 7;
  const stockLen = spec.stock === 'wood' ? 26 : spec.stock === 'poly' ? 22 : spec.stock === 'wire' ? 18 : 0;
  const rx0 = x0 + stockLen, rec = spec.rec || Math.round(spec.len * 0.3), rx1 = rx0 + rec;
  const pistolish = spec.cls === 'pistol' || spec.extra === 'raygum' || spec.extra === 'bknife';
  const gx = spec.grip ?? (pistolish ? x0 + 12 : rx0 + rec * 0.4);
  const gy = CY + (pistolish ? 6 : rh / 2 + 4);
  const hand = spec.hand || 0;
  const fx = spec.two ? Math.min(xEnd - 8, rx1 + Math.max(8, hand * 0.55)) : gx;
  const fy = spec.two ? CY + (spec.cls === 'shotgun' || spec.cls === 'launcher' ? 1 : 3) : gy;
  return { len: spec.len, gx, gy, mx: xEnd + (spec.mz === 'supp' ? 0 : 1), my: CY - (spec.extra === 'revolver' ? 2 : 1), fx, fy, two: !!spec.two };
}

type Cx = CanvasRenderingContext2D;
const rect = (x: Cx, c: string, a: number, b: number, w: number, h: number) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
const poly = (x: Cx, c: string, pts: number[][]) => { x.fillStyle = c; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); };
const circ = (x: Cx, c: string, a: number, b: number, r: number) => { x.fillStyle = c; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
const edge = (x: Cx, P: Pal, a: number, b: number, w: number) => rect(x, P.hi, a, b, w, 1);

function drawMag(x: Cx, P: Pal, kind: MagKind, mx: number, size: number, ry: number) {
  if (kind === 'none') return;
  if (kind === 'box') { poly(x, P.dark, [[mx, ry], [mx + 7, ry], [mx + 8, ry + size], [mx + 1, ry + size]]); rect(x, P.mid, mx + 1, ry + 1, 2, size - 2); }
  else if (kind === 'curve') { poly(x, P.dark, [[mx, ry], [mx + 7, ry], [mx + 11, ry + size * 0.6], [mx + 12, ry + size], [mx + 6, ry + size], [mx + 4, ry + size * 0.6]]); rect(x, P.mid, mx + 1, ry + 1, 2, size * 0.5); }
  else if (kind === 'banana') { poly(x, P.dark, [[mx, ry], [mx + 6, ry], [mx + 13, ry + size], [mx + 7, ry + size]]); }
  else if (kind === 'drum') { circ(x, P.dark, mx + 4, ry + size * 0.55, size * 0.55); circ(x, P.mid, mx + 4, ry + size * 0.55, size * 0.3); rect(x, P.dark, mx + 1, ry - 1, 6, 4); }
  else if (kind === 'tube') { rect(x, P.mid, mx, ry - 7, size, 3); edge(x, P, mx, ry - 7, size); }
}

function drawGunBody(x: Cx, spec: GunSpec, P: Pal) {
  const x0 = 4, xEnd = x0 + spec.len, rh = spec.rh || 7, bt = spec.bt || 3, ex = spec.extra;
  const wood = spec.wood ? P.wood : P.body, woodL = spec.wood ? P.woodL : P.mid;
  const pistolish = spec.cls === 'pistol';
  const stockLen = spec.stock === 'wood' ? 26 : spec.stock === 'poly' ? 22 : spec.stock === 'wire' ? 18 : 0;
  const rx0 = x0 + stockLen, rec = spec.rec || Math.round(spec.len * 0.3), rx1 = rx0 + rec, top = CY - rh / 2;
  x.lineJoin = 'round'; x.lineCap = 'round';

  if (ex === 'pistol') { // slide + frame + grip (m1911 / cz75)
    rect(x, P.dark, x0 + 2, CY + 1, xEnd - x0 - 6, 3);                                        // frame rail
    poly(x, P.body, [[x0 + 2, CY - 5], [xEnd - 3, CY - 5], [xEnd - 3, CY + 1], [x0 + 2, CY + 1]]); edge(x, P, x0 + 2, CY - 5, xEnd - x0 - 5);
    rect(x, P.dark, x0 + 8, CY - 4, 1, 4); rect(x, P.dark, x0 + 10, CY - 4, 1, 4); rect(x, P.dark, x0 + 12, CY - 4, 1, 4);   // slide serrations
    rect(x, P.mid, xEnd - 4, CY - 3, 4, 2);                                                    // barrel nose
    poly(x, P.dark, [[x0 + 8, CY + 1], [x0 + 17, CY + 1], [x0 + 14, CY + 15], [x0 + 5, CY + 15]]);   // grip
    rect(x, spec.mz === 'brake' ? P.accent : P.woodL, x0 + 8, CY + 4, 4, 7);
    x.strokeStyle = P.dark; x.lineWidth = 1.4; x.beginPath(); x.arc(x0 + 21, CY + 5, 4, 0.2, Math.PI * 0.95); x.stroke();   // trigger guard
    rect(x, P.hi, xEnd - 5, CY - 7, 2, 2); rect(x, P.hi, x0 + 3, CY - 7, 3, 2);                // sights
  } else if (ex === 'revolver') {
    rect(x, P.body, x0 + 8, CY - 4, spec.len - 12, 4); edge(x, P, x0 + 8, CY - 4, spec.len - 12);
    rect(x, P.mid, x0 + 20, CY + 0, spec.len - 24, 3);                                         // underlug
    circ(x, P.mid, x0 + 17, CY - 1, 6); circ(x, P.dark, x0 + 17, CY - 1, 2.6);
    for (let i = 0; i < 6; i++) circ(x, P.dark, x0 + 17 + Math.cos(i) * 3.6, CY - 1 + Math.sin(i) * 3.6, 0.9);
    poly(x, P.dark, [[x0 + 6, CY - 3], [x0 + 12, CY - 4], [x0 + 11, CY + 1], [x0 + 7, CY + 1]]);
    poly(x, P.wood, [[x0 + 6, CY + 1], [x0 + 14, CY + 1], [x0 + 10, CY + 15], [x0 + 2, CY + 13]]); rect(x, P.woodL, x0 + 5, CY + 3, 3, 8);
    x.strokeStyle = P.dark; x.lineWidth = 1.4; x.beginPath(); x.arc(x0 + 22, CY + 5, 4, 0.2, Math.PI * 0.95); x.stroke();
    rect(x, P.hi, spec.len - 2, CY - 7, 2, 3);
  } else if (ex === 'raygum') {
    poly(x, P.dark, [[x0 + 4, CY + 1], [x0 + 15, CY + 1], [x0 + 12, CY + 15], [x0 + 3, CY + 14]]); rect(x, P.woodL, x0 + 6, CY + 4, 4, 7);
    poly(x, P.body, [[x0 + 2, CY - 6], [x0 + 24, CY - 8], [x0 + 28, CY + 2], [x0 + 2, CY + 2]]); edge(x, P, x0 + 2, CY - 6, 22);
    rect(x, P.accent, x0 + 26, CY - 6, 22, 7); rect(x, P.mid, x0 + 26, CY - 6, 22, 2);
    poly(x, P.body, [[x0 + 44, CY - 9], [xEnd - 4, CY - 6], [xEnd - 4, CY + 3], [x0 + 44, CY + 5]]);     // flared emitter
    circ(x, P.dark, xEnd - 3, CY - 1.5, 6); circ(x, P.glow, xEnd - 3, CY - 1.5, 3.4); circ(x, '#ffffff', xEnd - 3, CY - 1.5, 1.4);
    circ(x, P.glow, x0 + 20, CY - 3, 2.2); circ(x, P.glow, x0 + 34, CY - 8, 2);                        // vents
    x.strokeStyle = P.hi; x.lineWidth = 1; x.beginPath(); x.arc(x0 + 38, CY - 1, 5, 4, 8.2); x.stroke();
  } else if (ex === 'thunder') {
    rect(x, wood, x0, CY - 3, 18, 7); poly(x, wood, [[x0, CY - 3], [x0 - 2, CY + 4], [x0 + 8, CY + 4]]);
    rect(x, P.body, x0 + 16, CY - 6, 24, 11); edge(x, P, x0 + 16, CY - 6, 24);
    poly(x, P.dark, [[x0 + 24, CY + 5], [x0 + 32, CY + 5], [x0 + 29, CY + 15], [x0 + 22, CY + 15]]);
    poly(x, P.mid, [[x0 + 40, CY - 10], [xEnd - 6, CY - 12], [xEnd, CY - 14], [xEnd, CY + 10], [xEnd - 6, CY + 8], [x0 + 40, CY + 5]]);   // wide horn
    poly(x, P.dark, [[xEnd - 4, CY - 11], [xEnd + 1, CY - 14], [xEnd + 1, CY + 10], [xEnd - 4, CY + 7]]);
    rect(x, P.accent, x0 + 40, CY - 1, spec.len - 46, 2);
    circ(x, P.glow, x0 + 30, CY - 1, 2.4);
  } else if (ex === 'waffe') {
    poly(x, wood, [[x0, CY - 4], [x0 + 22, CY - 5], [x0 + 22, CY + 4], [x0 + 4, CY + 6]]);       // stock (wood, our own take)
    rect(x, P.body, x0 + 20, CY - 7, 30, 11); edge(x, P, x0 + 20, CY - 7, 30);
    poly(x, P.dark, [[x0 + 28, CY + 4], [x0 + 36, CY + 4], [x0 + 33, CY + 14], [x0 + 26, CY + 14]]);
    rect(x, P.mid, x0 + 50, CY - 5, spec.len - 56, 6);                                           // barrel
    for (let i = 0; i < 3; i++) { rect(x, P.dark, x0 + 54 + i * 8, CY - 10, 4, 14); rect(x, P.glow, x0 + 55 + i * 8, CY - 9, 2, 12); }   // coils
    circ(x, P.glow, xEnd - 1, CY - 2, 3.2); circ(x, '#ffffff', xEnd - 1, CY - 2, 1.3);
    circ(x, P.glow, x0 + 34, CY - 2, 3); circ(x, P.dark, x0 + 34, CY - 2, 1.4);
    x.strokeStyle = P.glow; x.lineWidth = 1; x.beginPath(); x.moveTo(x0 + 24, CY - 8); x.lineTo(x0 + 30, CY - 11); x.lineTo(x0 + 36, CY - 8); x.lineTo(x0 + 42, CY - 11); x.stroke();
  } else if (ex === 'growl') {
    rect(x, P.body, x0, CY - 4, 24, 9); poly(x, P.dark, [[x0 + 12, CY + 5], [x0 + 20, CY + 5], [x0 + 17, CY + 15], [x0 + 10, CY + 15]]);
    rect(x, P.mid, x0 + 22, CY - 6, 30, 10); edge(x, P, x0 + 22, CY - 6, 30);
    rect(x, '#8fd8ff', x0 + 52, CY - 4, spec.len - 58, 6); rect(x, '#e8fbff', x0 + 52, CY - 4, spec.len - 58, 2);          // frost barrel
    for (let i = 0; i < 4; i++) poly(x, '#d8f6ff', [[x0 + 56 + i * 5, CY - 4], [x0 + 59 + i * 5, CY - 9], [x0 + 60 + i * 5, CY - 4]]);   // icicles
    for (let i = 0; i < 3; i++) poly(x, '#d8f6ff', [[x0 + 58 + i * 5, CY + 2], [x0 + 61 + i * 5, CY + 6], [x0 + 62 + i * 5, CY + 2]]);
    circ(x, '#8fd8ff', xEnd - 2, CY - 1, 4); circ(x, '#ffffff', xEnd - 2, CY - 1, 1.6);
  } else if (ex === 'crossbow') {
    rect(x, P.wood, x0, CY - 2, 50, 5); rect(x, P.woodL, x0, CY - 2, 50, 1.4); poly(x, P.dark, [[x0 + 18, CY + 3], [x0 + 26, CY + 3], [x0 + 23, CY + 13], [x0 + 16, CY + 13]]);
    x.strokeStyle = P.body; x.lineWidth = 3; x.beginPath(); x.moveTo(x0 + 54, CY - 16); x.quadraticCurveTo(x0 + 66, CY, x0 + 54, CY + 16); x.stroke();   // limbs
    x.strokeStyle = P.hi; x.lineWidth = 1; x.beginPath(); x.moveTo(x0 + 54, CY - 16); x.lineTo(x0 + 45, CY); x.lineTo(x0 + 54, CY + 16); x.stroke();     // string
    rect(x, P.hi, x0 + 30, CY - 3, spec.len - 34, 1.4); poly(x, P.accent, [[xEnd - 2, CY - 1.5], [xEnd - 8, CY - 4], [xEnd - 8, CY + 1]]);                  // bolt
    rect(x, P.dark, x0 + 34, CY - 6, 8, 3);
  } else if (ex === 'bknife') {
    poly(x, P.dark, [[x0 + 2, CY + 1], [x0 + 13, CY + 1], [x0 + 10, CY + 15], [x0 + 1, CY + 13]]); rect(x, P.body, x0, CY - 5, 36, 6); edge(x, P, x0, CY - 5, 36);
    poly(x, '#cfd6da', [[x0 + 36, CY - 4], [xEnd, CY - 2], [x0 + 36, CY]]); rect(x, '#8a9298', x0 + 36, CY - 2, 12, 1);                                    // blade
    rect(x, P.accent, x0 + 8, CY - 5, 3, 6);
  } else if (ex === 'chinalake') {
    rect(x, wood, x0, CY - 3, 26, 7); rect(x, woodL, x0, CY - 3, 26, 1.4);
    rect(x, P.body, x0 + 24, CY - 8, 30, 12); edge(x, P, x0 + 24, CY - 8, 30);
    rect(x, P.mid, x0 + 54, CY - 6, spec.len - 56, 8); circ(x, P.dark, xEnd - 1, CY - 2, 5); circ(x, '#ff9a3a', xEnd - 1, CY - 2, 2.4);                     // launcher tube + live round
    poly(x, P.dark, [[x0 + 30, CY + 4], [x0 + 38, CY + 4], [x0 + 34, CY + 14], [x0 + 27, CY + 14]]);
    rect(x, P.hi, x0 + 30, CY - 11, 4, 3);
  } else if (ex === 'law') {
    rect(x, P.body, x0 + 4, CY - 6, spec.len - 8, 12); edge(x, P, x0 + 4, CY - 6, spec.len - 8);
    rect(x, P.mid, x0 + 2, CY - 7, 6, 14); rect(x, P.mid, xEnd - 6, CY - 7, 6, 14); rect(x, P.dark, x0 + 36, CY - 9, 16, 3);                              // end caps + sight bar
    rect(x, '#8a7a30', x0 + 20, CY - 6, 4, 12);                                                                                                            // band
    poly(x, P.dark, [[x0 + 54, CY + 6], [x0 + 62, CY + 6], [x0 + 59, CY + 14], [x0 + 52, CY + 14]]);
  } else {
    // generic long gun: stock, receiver, handguard, barrel, magazine, sights, muzzle device, grip
    if (spec.stock === 'wood') { poly(x, wood, [[x0, CY - 3], [rx0 + 2, CY - 4], [rx0 + 2, CY + 3], [x0 + 6, CY + 6], [x0, CY + 4]]); rect(x, woodL, x0 + 2, CY - 3, 20, 1.3); }
    else if (spec.stock === 'poly') { poly(x, P.body, [[x0, CY - 3], [rx0 + 2, CY - 4], [rx0 + 2, CY + 3], [x0 + 6, CY + 5], [x0, CY + 3]]); edge(x, P, x0 + 2, CY - 3, 18); }
    else if (spec.stock === 'wire') { x.strokeStyle = P.mid; x.lineWidth = 1.8; x.beginPath(); x.moveTo(rx0 + 1, CY - 2); x.lineTo(x0 + 1, CY - 2); x.lineTo(x0 + 1, CY + 5); x.lineTo(rx0 - 4, CY + 2); x.stroke(); rect(x, P.dark, x0, CY - 3, 3, 9); }
    if (spec.stock === 'bull') { poly(x, P.body, [[x0, CY - rh / 2 + 1], [rx1, CY - rh / 2], [rx1, CY + rh / 2], [x0 + 2, CY + rh / 2 + 1]]); edge(x, P, x0, CY - rh / 2 + 1, rx1 - x0); rect(x, P.dark, x0, CY - 2, 3, 6); }
    else { rect(x, P.body, rx0, top, rec, rh); edge(x, P, rx0, top, rec); rect(x, P.dark, rx0 + rec * 0.55, top + 2, rec * 0.25, 2); }       // receiver + ejection port
    const hand = spec.hand || 0;
    if (hand > 0) { rect(x, spec.wood ? wood : P.mid, rx1, CY - rh / 2 + 1, hand, rh - 1.4); rect(x, spec.wood ? woodL : P.hi, rx1, CY - rh / 2 + 1, hand, 1.2); }
    rect(x, P.mid, rx1 + hand - 1, CY - bt / 2 - 0.5, xEnd - rx1 - hand + 1, bt); edge(x, P, rx1 + hand - 1, CY - bt / 2 - 0.5, xEnd - rx1 - hand + 1);
    if (spec.cls === 'shotgun' && spec.mag?.[0] === 'tube') { rect(x, P.body, rx1, CY + bt / 2, Math.max(8, xEnd - rx1 - 12), 2.6); rect(x, P.hi, rx1 + hand * 0.4, CY + bt / 2 + 0.4, 6, 3); }
    if (spec.cls === 'shotgun' && spec.stock === 'wood' && !spec.mag?.[0] || spec.stock === 'wood' && spec.cls === 'shotgun') { rect(x, P.mid, rx1 - 2, CY + bt / 2, xEnd - rx1 - 6, bt - 0.4); rect(x, wood, rx1 + 4, CY + bt / 2, 18, bt + 1); }   // double barrel
    if (spec.mz === 'flash') poly(x, P.dark, [[xEnd - 6, CY - 3], [xEnd, CY - 2.6], [xEnd, CY + 1.2], [xEnd - 6, CY + 1.6]]);
    else if (spec.mz === 'brake') { rect(x, P.dark, xEnd - 6, CY - 3.2, 6, bt + 2.4); rect(x, P.hi, xEnd - 5, CY - 3.2, 1, bt + 2.4); rect(x, P.hi, xEnd - 3, CY - 3.2, 1, bt + 2.4); }
    else if (spec.mz === 'supp') { rect(x, P.dark, xEnd - 26, CY - 3.6, 26, 7); edge(x, P, xEnd - 26, CY - 3.6, 26); }
    const gripX = rx0 + rec * 0.4, gy = CY + rh / 2;
    poly(x, P.dark, [[gripX, gy], [gripX + 6, gy], [gripX + 3, gy + 10], [gripX - 3, gy + 9]]); if (spec.wood) rect(x, P.wood, gripX - 1, gy + 1, 3, 7);
    x.strokeStyle = P.dark; x.lineWidth = 1.3; x.beginPath(); x.arc(gripX + 9, gy + 1, 4, 0.2, Math.PI * 0.95); x.stroke();
    const m = spec.mag; if (m) drawMag(x, P, m[0], m[1] + 4, m[2], gy - 1);
    if (spec.sight === 'iron' || spec.sight === 'rear') { rect(x, P.dark, xEnd - 4, CY - bt / 2 - 3, 2, 3); rect(x, P.dark, rx1 - 4, top - 3, 3, 3); }
    if (spec.sight === 'carry') { rect(x, P.mid, rx0 + 4, top - 4, rec - 8, 2); rect(x, P.dark, rx0 + 3, top - 4, 2, 4); rect(x, P.dark, rx1 - 5, top - 4, 2, 4); rect(x, P.dark, xEnd - 8, CY - bt / 2 - 3, 2, 3); }
    if (spec.sight === 'scope') { const sx = rx0 + 2, sl = Math.max(22, rec - 2); rect(x, P.dark, sx, top - 7, sl, 5); rect(x, P.mid, sx + 1, top - 7, sl - 2, 1.4); circ(x, P.hi, sx + sl, top - 4.5, 3); circ(x, '#6aa8d8', sx + sl, top - 4.5, 1.6); rect(x, P.dark, sx + 4, top - 3, 3, 3); rect(x, P.dark, sx + sl - 6, top - 3, 3, 3); }
  }
}

/** Hands (gloves) at the grip and, for two-handed guns, the fore-grip. Drawn only for the held version. */
function drawHands(x: Cx, spec: GunSpec, P: Pal) {
  const g = gunGeom(spec);
  const hand = (a: number, b: number) => { circ(x, P.handD, a, b, 4.2); circ(x, P.hand, a, b - 0.4, 3.5); };
  if (g.two) { x.strokeStyle = P.handD; x.lineWidth = 3.2; x.lineCap = 'round'; x.beginPath(); x.moveTo(g.fx - 5, g.fy + 7); x.lineTo(g.fx, g.fy + 2); x.stroke(); hand(g.fx, g.fy + 1.5); }
  hand(g.gx + 1, g.gy - 3);
}

/** Draw one gun (picture only, or held with hands) into a 128x40 canvas. pap = the Pack-a-Punch variant. */
export function drawGun(x: Cx, spec: GunSpec, opts: { pap?: boolean; hands?: boolean } = {}) {
  const P = opts.pap ? PAP : PAL;
  x.clearRect(0, 0, SHEET_W, SHEET_H);
  if (opts.pap) {
    const t = document.createElement('canvas'); t.width = SHEET_W; t.height = SHEET_H;
    drawGunBody(t.getContext('2d')!, spec, P);
    x.save(); x.shadowColor = P.glow; x.shadowBlur = 7; x.drawImage(t, 0, 0); x.shadowBlur = 3; x.drawImage(t, 0, 0); x.restore();
    x.fillStyle = '#fff'; for (const [a, b] of [[20, 8], [58, 12], [92, 7], [104, 18]] as const) { x.globalAlpha = 0.85; x.fillRect(a - 0.6, b - 2, 1.2, 4); x.fillRect(a - 2, b - 0.6, 4, 1.2); } x.globalAlpha = 1;
  } else drawGunBody(x, spec, P);
  if (opts.hands) drawHands(x, spec, P);
}

const cache = new Map<string, HTMLCanvasElement>();
/** Cached sprite canvas for a gun (browser only). */
export function gunCanvas(id: string, cls: GunClass, pap: boolean, hands = false): HTMLCanvasElement {
  const k = `${id}|${cls}|${pap ? 1 : 0}|${hands ? 1 : 0}`; let c = cache.get(k);
  if (!c) { c = document.createElement('canvas'); c.width = SHEET_W; c.height = SHEET_H; drawGun(c.getContext('2d')!, specFor(id, cls), { pap, hands }); cache.set(k, c); }
  return c;
}
/** On-screen length of the held gun in game pixels (player radius is about 12). */
export const heldLength = (spec: GunSpec) => Math.max(20, Math.min(46, Math.round(spec.len * 0.4)));
