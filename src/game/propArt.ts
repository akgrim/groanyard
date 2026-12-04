/* Furniture drawn in code, true to the map scale (1 tile = 40 px = one chair), top-down, in four facings.
   Each drawer paints the prop with its FRONT toward +y (south); the other facings are the same drawing turned
   90/180/270 degrees, then shadow and light are added in screen space so every facing is lit from the top-left.
   Tall things (bookcases, lockers, cabinets) get a long cast shadow and a visible front face so they read as
   standing up, not lying on the floor. */
import { PROP_DEFS, Face } from '../sim/props';

type Ctx = CanvasRenderingContext2D;
type Drawer = (g: Ctx, w: number, h: number, seed: number) => void;

const rr = (g: Ctx, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); };
const fillRR = (g: Ctx, x: number, y: number, w: number, h: number, r: number, c: string) => { rr(g, x, y, w, h, r); g.fillStyle = c; g.fill(); };
const strokeRR = (g: Ctx, x: number, y: number, w: number, h: number, r: number, c: string, lw = 1) => { rr(g, x, y, w, h, r); g.strokeStyle = c; g.lineWidth = lw; g.stroke(); };
function rnd(seed: number) { let s = seed | 0 || 1; return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; }
function grain(g: Ctx, x: number, y: number, w: number, h: number, c: string, n: number, horiz = true, seed = 1) {
  const r = rnd(seed); g.strokeStyle = c; g.lineWidth = 0.6;
  for (let i = 0; i < n; i++) { g.beginPath(); if (horiz) { const yy = y + r() * h; g.moveTo(x + 1, yy); g.bezierCurveTo(x + w * 0.3, yy + (r() - 0.5) * 2, x + w * 0.7, yy + (r() - 0.5) * 2, x + w - 1, yy); } else { const xx = x + r() * w; g.moveTo(xx, y + 1); g.lineTo(xx + (r() - 0.5) * 2, y + h - 1); } g.stroke(); }
}
function wood(g: Ctx, x: number, y: number, w: number, h: number, base: string, dark: string, r = 3, seed = 1) {
  fillRR(g, x, y, w, h, r, base); grain(g, x, y, w, h, dark, Math.max(3, Math.round(h / 4)), w >= h, seed); strokeRR(g, x + 0.5, y + 0.5, w - 1, h - 1, r, 'rgba(0,0,0,0.55)', 1);
}
/** a front face strip: what you see of a tall object's front from a slightly tilted top-down camera */
function frontFace(g: Ctx, x: number, y: number, w: number, fh: number, c: string) { g.fillStyle = c; g.fillRect(x, y, w, fh); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y + fh - 1.5, w, 1.5); }

const chairD = (seat: string, back: string): Drawer => (g, w, h, _s) => {
  fillRR(g, w * 0.12, h * 0.3, w * 0.76, h * 0.62, 4, seat);                    // seat
  g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(w * 0.18, h * 0.36, w * 0.64, h * 0.2);
  fillRR(g, w * 0.08, h * 0.06, w * 0.84, h * 0.24, 3, back);                     // backrest at the back (north)
  g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(w * 0.12, h * 0.08, w * 0.76, 2);
  strokeRR(g, w * 0.08, h * 0.06, w * 0.84, h * 0.86, 4, 'rgba(0,0,0,0.6)', 1);
};
const DRAW: Record<string, Drawer> = {
  chair: chairD('#7a5236', '#4e3220'),
  strap_chair: (g, w, h) => {
    chairD('#5b5f5a', '#3a3d3a')(g, w, h, 1);
    g.fillStyle = '#2a1a10'; g.fillRect(w * 0.05, h * 0.45, w * 0.9, 3); g.fillRect(w * 0.05, h * 0.68, w * 0.9, 3); // straps
    g.fillStyle = '#c0c0b8'; g.fillRect(w * 0.08, h * 0.44, 3, 5); g.fillRect(w * 0.88, h * 0.44, 3, 5);
  },
  armchair: (g, w, h) => {
    fillRR(g, 0, 0, w, h, 6, '#5a2a30'); fillRR(g, w * 0.16, h * 0.3, w * 0.68, h * 0.62, 5, '#7a3a40');
    g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(w * 0.2, h * 0.34, w * 0.6, 3); strokeRR(g, 0.5, 0.5, w - 1, h - 1, 6, 'rgba(0,0,0,0.6)');
  },
  couch: (g, w, h) => {
    fillRR(g, 0, 0, w, h, 6, '#3e3058');                                          // frame
    fillRR(g, 3, 2, w - 6, h * 0.3, 4, '#33284a');                                 // back cushion
    const n = Math.max(2, Math.round(w / 42)), cw = (w - w * 0.16) / n;
    for (let i = 0; i < n; i++) { fillRR(g, w * 0.08 + i * cw + 1, h * 0.34, cw - 2, h * 0.58, 4, '#55447a'); g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(w * 0.08 + i * cw + 4, h * 0.38, cw - 8, 3); }
    fillRR(g, 0, h * 0.1, w * 0.08, h * 0.88, 3, '#2e2444'); fillRR(g, w * 0.92, h * 0.1, w * 0.08, h * 0.88, 3, '#2e2444'); // arms
    strokeRR(g, 0.5, 0.5, w - 1, h - 1, 6, 'rgba(0,0,0,0.6)');
  },
  table: (g, w, h, s) => { wood(g, 0, 0, w, h, '#7a5634', 'rgba(40,22,10,0.45)', 5, s); g.strokeStyle = 'rgba(255,230,190,0.18)'; g.lineWidth = 2; rr(g, 4, 4, w - 8, h - 8, 4); g.stroke(); },
  dining_table: (g, w, h, s) => {
    fillRR(g, 0, 0, w, h, 6, '#e8e2d2'); g.strokeStyle = 'rgba(120,110,90,0.35)'; g.lineWidth = 1;
    for (let x = 12; x < w; x += 18) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }                  // cloth folds
    fillRR(g, w * 0.12, h * 0.38, w * 0.76, h * 0.24, 3, '#8a1f2a');                                                   // runner
    const r = rnd(s); for (let i = 0; i < 3; i++) { const cx = w * (0.3 + i * 0.2), cy = h * 0.5; g.fillStyle = '#d8b84a'; g.beginPath(); g.arc(cx, cy, 4, 0, 7); g.fill(); g.fillStyle = '#fff3c0'; g.beginPath(); g.arc(cx, cy, 1.6 + r(), 0, 7); g.fill(); }
    for (const [px, py] of [[0.2, 0.18], [0.5, 0.18], [0.8, 0.18], [0.2, 0.82], [0.5, 0.82], [0.8, 0.82]]) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(w * px, h * py, 6, 0, 7); g.fill(); g.strokeStyle = '#b0a890'; g.stroke(); }
    strokeRR(g, 0.5, 0.5, w - 1, h - 1, 6, 'rgba(0,0,0,0.45)');
  },
  coffee_table: (g, w, h, s) => { wood(g, 0, 0, w, h, '#5a3a22', 'rgba(20,10,4,0.5)', 4, s); fillRR(g, w * 0.3, h * 0.3, w * 0.2, h * 0.4, 2, '#c8b890'); },
  side_table: (g, w, h, s) => { wood(g, 0, 0, w, h, '#5a3a22', 'rgba(20,10,4,0.5)', w / 2, s); g.fillStyle = '#e0d080'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.18, 0, 7); g.fill(); },
  desk: (g, w, h, s) => {
    wood(g, 0, 0, w, h, '#6a4a30', 'rgba(30,16,6,0.45)', 3, s);
    frontFace(g, 0, h - 6, w, 6, '#4a3020'); g.fillStyle = '#c8a860'; g.fillRect(w * 0.25, h - 4, 6, 2); g.fillRect(w * 0.7, h - 4, 6, 2);
    g.fillStyle = '#ece4cc'; g.save(); g.translate(w * 0.3, h * 0.4); g.rotate(-0.2); g.fillRect(-7, -5, 14, 10); g.restore();
  },
  computer: (g, w, h) => {
    fillRR(g, w * 0.18, 0, w * 0.64, h * 0.62, 3, '#c9c1a6');                           // CRT body (deep, boxy)
    fillRR(g, w * 0.24, h * 0.06, w * 0.52, h * 0.36, 2, '#a59d84');
    fillRR(g, w * 0.16, h * 0.5, w * 0.68, h * 0.16, 2, '#d8d0b4');                     // bezel at the front
    g.fillStyle = '#0b2a12'; g.fillRect(w * 0.24, h * 0.52, w * 0.52, h * 0.1);         // screen edge, glowing green
    g.fillStyle = 'rgba(90,255,120,0.75)'; g.fillRect(w * 0.26, h * 0.555, w * 0.3, 1.5); g.fillRect(w * 0.26, h * 0.59, w * 0.18, 1.5);
    fillRR(g, w * 0.12, h * 0.74, w * 0.76, h * 0.22, 2, '#bdb59a');                    // keyboard
    g.fillStyle = '#8e876f'; for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) g.fillRect(w * 0.15 + i * w * 0.058, h * 0.77 + j * h * 0.08, w * 0.04, h * 0.05);
    strokeRR(g, w * 0.18, 0, w * 0.64, h * 0.62, 3, 'rgba(0,0,0,0.5)');
  },
  bookcase: (g, w, h, s) => {
    // top board (back part) + the front face full of book spines
    wood(g, 0, 0, w, h * 0.45, '#4a3220', 'rgba(15,8,2,0.6)', 2, s);
    frontFace(g, 0, h * 0.45, w, h * 0.55, '#2e1e12');
    const r = rnd(s + 7), cols = ['#8a2a2a', '#2a4a7a', '#3a6a3a', '#c8a050', '#6a3a6a', '#a8a090', '#7a4a20'];
    let x = 3; while (x < w - 4) { const bw = 3 + r() * 4; g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, h * 0.5 + r() * 2, bw - 0.8, h * 0.42); x += bw; }
    g.fillStyle = '#4a3220'; for (let k = 1; k < 3; k++) g.fillRect(w * k / 3 - 1.5, h * 0.45, 3, h * 0.55);   // uprights
    strokeRR(g, 0.5, 0.5, w - 1, h - 1, 2, 'rgba(0,0,0,0.7)');
  },
  shelf: (g, w, h, s) => DRAW.bookcase(g, w, h, s),
  locker: (g, w, h) => {
    fillRR(g, 0, 0, w, h * 0.55, 2, '#5d6e62'); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(2, 2, w - 4, 2);
    frontFace(g, 0, h * 0.55, w, h * 0.45, '#46554b');
    g.fillStyle = '#2a332d'; for (let i = 0; i < 3; i++) g.fillRect(w * 0.2, h * 0.6 + i * 3, w * 0.6, 1.2);          // vents
    g.fillStyle = '#c8c8b8'; g.fillRect(w * 0.78, h * 0.72, 2.5, h * 0.2);                                              // handle
    g.fillStyle = '#9a3a2a'; g.fillRect(w * 0.08, h * 0.88, w * 0.3, 2);                                               // rust
    strokeRR(g, 0.5, 0.5, w - 1, h - 1, 2, 'rgba(0,0,0,0.7)');
  },
  cabinet: (g, w, h, s) => {
    wood(g, 0, 0, w, h * 0.55, '#5a4430', 'rgba(20,10,4,0.5)', 2, s); frontFace(g, 0, h * 0.55, w, h * 0.45, '#3e2e20');
    g.fillStyle = '#d0b070'; g.fillRect(w * 0.45, h * 0.7, 2, h * 0.18); g.fillRect(w * 0.55, h * 0.7, 2, h * 0.18);
    strokeRR(g, 0.5, 0.5, w - 1, h - 1, 2, 'rgba(0,0,0,0.7)');
  },
  fridge: (g, w, h) => { fillRR(g, 0, 0, w, h * 0.7, 3, '#dcdcd2'); frontFace(g, 0, h * 0.7, w, h * 0.3, '#b8b8ae'); g.fillStyle = '#7a7a70'; g.fillRect(w * 0.8, h * 0.74, 2, h * 0.2); strokeRR(g, 0.5, 0.5, w - 1, h - 1, 3, 'rgba(0,0,0,0.6)'); },
  counter: (g, w, h, s) => {
    fillRR(g, 0, 0, w, h * 0.78, 3, '#8a7a68'); g.fillStyle = 'rgba(255,255,255,0.1)'; for (let x = 8; x < w; x += 22) g.fillRect(x, 3, 10, h * 0.7);   // marble
    frontFace(g, 0, h * 0.78, w, h * 0.22, '#5a3a22');
    const r = rnd(s); for (let x = 10; x < w - 8; x += 16 + r() * 18) { g.fillStyle = ['#3a6a3a', '#7a3a1a', '#c8c0a0', '#2a3a5a'][Math.floor(r() * 4)]; g.beginPath(); g.arc(x, h * (0.25 + r() * 0.3), 3, 0, 7); g.fill(); }
    strokeRR(g, 0.5, 0.5, w - 1, h - 1, 3, 'rgba(0,0,0,0.6)');
  },
  bar_stool: (g, w, h) => { g.fillStyle = '#2a1a10'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.48, 0, 7); g.fill(); g.fillStyle = '#8a2a2a'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.38, 0, 7); g.fill(); },
  piano: (g, w, h) => {
    fillRR(g, 0, 0, w, h * 0.72, 4, '#141010'); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(4, 3, w - 8, 2);
    g.fillStyle = '#f2eee0'; g.fillRect(2, h * 0.72, w - 4, h * 0.2);                                                    // keys at the front
    g.fillStyle = '#111'; for (let x = 4; x < w - 4; x += 5) if ((x / 5 | 0) % 7 !== 2 && (x / 5 | 0) % 7 !== 6) g.fillRect(x + 2.5, h * 0.72, 2, h * 0.12);
    fillRR(g, w * 0.35, h * 0.94, w * 0.3, h * 0.06, 2, '#2a2020');
  },
  seats: (g, w, h) => {
    const n = Math.max(1, Math.round(w / 40)), sw = w / n;
    for (let i = 0; i < n; i++) {
      const x = i * sw;
      fillRR(g, x + 2, 0, sw - 4, h * 0.34, 3, '#5a1018');                       // seat back
      fillRR(g, x + 4, h * 0.36, sw - 8, h * 0.58, 3, '#8a1c28');               // folded seat
      g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(x + 6, h * 0.4, sw - 12, 2);
      g.fillStyle = '#2a1a10'; g.fillRect(x, h * 0.1, 2.5, h * 0.85);             // armrest
    }
    g.fillStyle = '#2a1a10'; g.fillRect(w - 2.5, h * 0.1, 2.5, h * 0.85);
  },
  vanity: (g, w, h, s) => {
    wood(g, 0, h * 0.25, w, h * 0.75, '#6a4630', 'rgba(20,10,4,0.5)', 3, s);
    fillRR(g, w * 0.08, 0, w * 0.84, h * 0.26, 2, '#c8d8e0'); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(w * 0.12, h * 0.05, w * 0.3, 2);
    g.fillStyle = '#fff2b0'; for (let x = w * 0.12; x < w * 0.9; x += w * 0.14) { g.beginPath(); g.arc(x, h * 0.02 + 2, 2.2, 0, 7); g.fill(); }
    g.fillStyle = '#d07090'; g.fillRect(w * 0.3, h * 0.5, 4, 6); g.fillStyle = '#e0d0a0'; g.fillRect(w * 0.6, h * 0.55, 8, 4);
  },
  costume_rack: (g, w, h, s) => {
    g.fillStyle = '#2a2a2a'; g.fillRect(2, h / 2 - 1.5, w - 4, 3); g.fillRect(0, h * 0.2, 4, h * 0.6); g.fillRect(w - 4, h * 0.2, 4, h * 0.6);
    const r = rnd(s), cols = ['#8a2a5a', '#2a5a8a', '#d0b040', '#3a7a4a', '#6a2a2a', '#e0e0d0'];
    for (let x = 6; x < w - 6; x += 5 + r() * 4) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.beginPath(); g.ellipse(x, h / 2, 3 + r() * 1.5, h * 0.42, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke(); }
  },
  mannequin: (g, w, h) => { g.fillStyle = '#d8c8a8'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.42, h * 0.3, 0, 0, 7); g.fill(); g.fillStyle = '#e8dcc0'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.18, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.4)'; g.stroke(); },
  projector: (g, w, h) => {
    fillRR(g, w * 0.1, h * 0.25, w * 0.8, h * 0.55, 4, '#3c3830'); g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(w * 0.14, h * 0.28, w * 0.7, 2);
    for (const cx of [0.3, 0.7]) { g.fillStyle = '#1a1a1a'; g.beginPath(); g.arc(w * cx, h * 0.22, h * 0.2, 0, 7); g.fill(); g.strokeStyle = '#8a8a80'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#5a5a50'; g.beginPath(); g.arc(w * cx, h * 0.22, 3, 0, 7); g.fill(); }
    fillRR(g, w * 0.42, h * 0.78, w * 0.16, h * 0.2, 2, '#222'); g.fillStyle = '#fff6c0'; g.beginPath(); g.arc(w / 2, h * 0.98, 3, 0, 7); g.fill();
  },
  ticket_booth: (g, w, h) => {
    fillRR(g, 0, 0, w, h * 0.8, 6, '#6a1a1a'); fillRR(g, 6, 6, w - 12, h * 0.8 - 12, 4, '#8a2a24');
    g.strokeStyle = '#d8b050'; g.lineWidth = 2; rr(g, 6, 6, w - 12, h * 0.8 - 12, 4); g.stroke();
    g.fillStyle = '#d8b050'; for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(w / 2, h * 0.4); g.lineTo(w * i / 5, 6); g.stroke(); }
    frontFace(g, 0, h * 0.8, w, h * 0.2, '#4a1010'); g.fillStyle = '#c8e0e8'; g.fillRect(w * 0.3, h * 0.82, w * 0.4, h * 0.12);
  },
  stanchion: (g, w, h) => {
    g.strokeStyle = '#a01a28'; g.lineWidth = 3; g.beginPath(); g.moveTo(6, h / 2); g.quadraticCurveTo(w / 2, h / 2 + 4, w - 6, h / 2); g.stroke();
    for (const x of [6, w - 6]) { g.fillStyle = '#d8b050'; g.beginPath(); g.arc(x, h / 2, 5, 0, 7); g.fill(); g.strokeStyle = '#6a4a10'; g.lineWidth = 1; g.stroke(); }
  },
  easel: (g, w, h) => { g.fillStyle = '#4a3020'; g.fillRect(w * 0.1, h * 0.1, 3, h * 0.8); g.fillRect(w * 0.9 - 3, h * 0.1, 3, h * 0.8); fillRR(g, w * 0.05, h * 0.3, w * 0.9, h * 0.6, 2, '#e8d8a8'); g.fillStyle = '#8a1a1a'; g.fillRect(w * 0.15, h * 0.4, w * 0.7, h * 0.12); g.fillStyle = '#2a2a2a'; g.fillRect(w * 0.2, h * 0.6, w * 0.6, 2); },
  bed: (g, w, h, s) => { wood(g, 0, 0, w, h, '#4a3020', 'rgba(20,10,4,0.5)', 4, s); fillRR(g, 4, 4, w - 8, h - 8, 4, '#d8d0c0'); fillRR(g, w * 0.12, 7, w * 0.76, h * 0.18, 4, '#f4f0e8'); fillRR(g, 4, h * 0.35, w - 8, h * 0.62, 4, '#5a6a8a'); },
  sandbag: (g, w, h) => { const n = Math.max(2, Math.round(w / 18)); for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) fillRR(g, i * w / n + (r ? w / n / 2 : 0) - (r ? 0 : 0), r * h / 2, w / n - 1, h / 2 - 1, 5, r ? '#8a7a50' : '#7a6a40'); },
  fence: (g, w, h) => { g.fillStyle = '#6a5a40'; g.fillRect(0, h / 2 - 2, w, 4); for (let x = 0; x < w; x += 12) g.fillRect(x, 0, 4, h); },
  car: (g, w, h) => { fillRR(g, 0, 0, w, h, 10, '#3a4a5a'); fillRR(g, w * 0.12, h * 0.2, w * 0.76, h * 0.22, 4, '#a8c0d0'); fillRR(g, w * 0.14, h * 0.44, w * 0.72, h * 0.3, 4, '#33414e'); fillRR(g, w * 0.12, h * 0.74, w * 0.76, h * 0.1, 3, '#8aa0b0'); g.fillStyle = '#f0e8a0'; g.fillRect(w * 0.1, h - 4, 8, 3); g.fillRect(w * 0.9 - 8, h - 4, 8, 3); },
  wreck: (g, w, h) => { DRAW.car(g, w, h, 1); g.fillStyle = 'rgba(60,30,10,0.6)'; g.beginPath(); g.arc(w * 0.4, h * 0.5, w * 0.3, 0, 7); g.fill(); g.fillStyle = 'rgba(20,10,5,0.6)'; g.fillRect(w * 0.2, h * 0.6, w * 0.5, h * 0.1); },
  carpet: (g, w, h, s) => {
    fillRR(g, 0, 0, w, h, 4, '#6a1a24'); g.strokeStyle = '#d8b050'; g.lineWidth = 3; rr(g, 7, 7, w - 14, h - 14, 3); g.stroke();
    fillRR(g, 12, 12, w - 24, h - 24, 3, '#7e2230'); g.strokeStyle = 'rgba(216,176,80,0.6)'; g.lineWidth = 1.2; rr(g, 18, 18, w - 36, h - 36, 3); g.stroke();
    g.strokeStyle = 'rgba(216,176,80,0.45)'; g.lineWidth = 1;
    for (let x = 28; x < w - 24; x += 26) for (let y = 28; y < h - 24; y += 26) { g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y); g.lineTo(x, y + 6); g.lineTo(x - 6, y); g.closePath(); g.stroke(); }
    g.fillStyle = 'rgba(232,216,168,0.8)'; for (let x = 4; x < w - 2; x += 4) { g.fillRect(x, -0, 1.2, 3); g.fillRect(x, h - 3, 1.2, 3); } // fringe
    void s;
  },
  rug: (g, w, h, s) => {
    fillRR(g, 0, 0, w, h, 4, '#2a3a5a'); g.strokeStyle = '#c8a050'; g.lineWidth = 2.5; rr(g, 6, 6, w - 12, h - 12, 3); g.stroke();
    fillRR(g, 11, 11, w - 22, h - 22, 3, '#34486e'); g.fillStyle = 'rgba(200,160,80,0.5)'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.22, h * 0.22, 0, 0, 7); g.fill();
    g.fillStyle = '#34486e'; g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.15, h * 0.15, 0, 0, 7); g.fill(); void s;
  }
};
/** which kinds are drawn here (everything else keeps its painted / placeholder sprite) */
export const PROP_ART_KINDS = new Set(Object.keys(DRAW));
const FLAT = new Set(['carpet', 'rug']);

export function propArtKey(kind: string, face: Face, w: number, h: number) { return `pa:${kind}:${face}:${Math.round(w)}x${Math.round(h)}`; }

/** Render one prop in one facing. w/h are the footprint along the front / depth (unrotated). Returns the canvas and the
 *  footprint offset inside it (the canvas also holds the shadow). */
export function renderPropArt(kind: string, face: Face, w: number, h: number, seed = 1, res = 2): { canvas: HTMLCanvasElement; ox: number; oy: number; fw: number; fh: number } | null {
  const draw = DRAW[kind]; if (!draw) return null;
  const d = PROP_DEFS[kind], ht = FLAT.has(kind) ? 0 : (d?.ht ?? 0.3);
  const turned = face === 'e' || face === 'w', fw = turned ? h : w, fh = turned ? w : h;
  const sh = Math.round(4 + ht * 16), pad = sh + 4;
  const cw = Math.ceil((fw + pad * 2) * res), ch = Math.ceil((fh + pad * 2) * res);
  // 1) the prop itself, turned to its facing
  const body = document.createElement('canvas'); body.width = cw; body.height = ch;
  const b = body.getContext('2d')!; b.scale(res, res); b.translate(pad + fw / 2, pad + fh / 2);
  b.rotate(face === 's' ? 0 : face === 'n' ? Math.PI : face === 'e' ? -Math.PI / 2 : Math.PI / 2);
  b.translate(-w / 2, -h / 2); draw(b, w, h, seed);
  // 2) compose: cast shadow down-right (longer for taller things), the body, then top-left light
  const out = document.createElement('canvas'); out.width = cw; out.height = ch; const o = out.getContext('2d')!;
  if (ht > 0) {
    const sc = document.createElement('canvas'); sc.width = cw; sc.height = ch; const s2 = sc.getContext('2d')!;
    s2.drawImage(body, 0, 0); s2.globalCompositeOperation = 'source-in'; s2.fillStyle = 'rgba(0,0,0,1)'; s2.fillRect(0, 0, cw, ch);
    o.save(); o.globalAlpha = 0.42; o.filter = `blur(${Math.max(1, ht * 3 * res)}px)`;
    for (let k = 1; k <= 3; k++) o.drawImage(sc, sh * res * k / 3 * 0.7, sh * res * k / 3);
    o.restore();
  }
  // AQ polish: tight contact shadow (grounds it) + a thin dark rim so props read against any floor
  {
    const sil = document.createElement('canvas'); sil.width = cw; sil.height = ch; const s3 = sil.getContext('2d')!;
    s3.drawImage(body, 0, 0); s3.globalCompositeOperation = 'source-in'; s3.fillStyle = '#0c0805'; s3.fillRect(0, 0, cw, ch);
    if (ht > 0) { o.save(); o.globalAlpha = 0.5; o.filter = `blur(${res}px)`; o.drawImage(sil, res * 0.8, res * 1.4); o.restore(); }
    o.save(); o.globalAlpha = FLAT.has(kind) ? 0.25 : 0.55; const k = res * 0.7;
    for (const [dx, dy] of [[k, 0], [-k, 0], [0, k], [0, -k]]) o.drawImage(sil, dx, dy);
    o.restore();
  }
  o.drawImage(body, 0, 0);
  // AQ polish: fine seeded grain (wear) on the surface, so flat fills look less like vector shapes
  {
    o.save(); o.globalCompositeOperation = 'source-atop'; let q = (seed * 9301 + 49297) % 233280 || 1;
    const rnd = () => (q = (q * 9301 + 49297) % 233280) / 233280, n = Math.min(900, Math.round(fw * fh / 14));
    for (let i = 0; i < n; i++) { const v = rnd(); o.fillStyle = v < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,245,225,0.06)'; o.fillRect(rnd() * cw, rnd() * ch, res, res); }
    o.restore();
  }
  if (!FLAT.has(kind)) {
    o.save(); o.globalCompositeOperation = 'source-atop';
    const gr = o.createLinearGradient(pad * res, pad * res, (pad + fw) * res, (pad + fh) * res);
    gr.addColorStop(0, 'rgba(255,240,210,0.2)'); gr.addColorStop(0.45, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.24)');
    o.fillStyle = gr; o.fillRect(0, 0, cw, ch); o.restore();
  }
  return { canvas: out, ox: pad, oy: pad, fw, fh };
}
