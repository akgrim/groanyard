/* Furniture groupings at true scale (1 cell = 40 px = about one chair). Coordinates are cell units for the
   centre of the group (fractions allowed); every piece gets an explicit facing. */
import { CELL as C } from './data';
import { MapProp, Face } from './props';

export const Q = (kind: string, cx: number, cy: number, face?: Face, extra?: Partial<MapProp>): MapProp =>
  ({ kind, x: cx * C, y: cy * C, ...(face ? { face } : {}), ...extra });

/** 7x5 carpet, 5x3 table, 8 chairs facing it (3 per long side, 1 per end). `along` = 'x' puts the long side east-west. */
export function diningSet(cx: number, cy: number, along: 'x' | 'y' = 'x', carpet = 'carpet'): MapProp[] {
  const out: MapProp[] = [];
  if (along === 'x') {
    out.push(Q(carpet, cx, cy), Q('dining_table', cx, cy, 's'));
    for (const dx of [-1.7, 0, 1.7]) { out.push(Q('chair', cx + dx, cy - 2.05, 's'), Q('chair', cx + dx, cy + 2.05, 'n')); }
    out.push(Q('chair', cx - 3.05, cy, 'e'), Q('chair', cx + 3.05, cy, 'w'));
  } else {
    out.push(Q(carpet, cx, cy, undefined, { rot: Math.PI / 2 }), Q('dining_table', cx, cy, 'e'));
    for (const dy of [-1.7, 0, 1.7]) { out.push(Q('chair', cx - 2.05, cy + dy, 'e'), Q('chair', cx + 2.05, cy + dy, 'w')); }
    out.push(Q('chair', cx, cy - 3.05, 's'), Q('chair', cx, cy + 3.05, 'n'));
  }
  return out;
}
/** Sitting area: 5x3 rug, a 3x1 couch facing a coffee table, two armchairs at the ends. `face` = which way the couch looks. */
export function loungeSet(cx: number, cy: number, face: Face = 's'): MapProp[] {
  const v = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[face], px = -v[1], py = v[0];
  const back = (k: number) => [cx - v[0] * k, cy - v[1] * k];
  const opp: Record<Face, Face> = { n: 's', s: 'n', e: 'w', w: 'e' };
  const side = (k: number): Face => (px * k > 0 ? 'w' : px * k < 0 ? 'e' : py * k > 0 ? 'n' : 's');
  const [bx, by] = back(1);
  return [
    Q('rug', cx, cy, undefined, face === 'e' || face === 'w' ? { rot: Math.PI / 2 } : {}),
    Q('couch', bx, by, face),
    Q('coffee_table', cx + v[0] * 0.3, cy + v[1] * 0.3, face),
    Q('armchair', cx + px * 2.2 + v[0] * 0.3, cy + py * 2.2 + v[1] * 0.3, side(1)),
    Q('armchair', cx - px * 2.2 + v[0] * 0.3, cy - py * 2.2 + v[1] * 0.3, side(-1)),
    ...(opp ? [] : [])
  ];
}
/** n bookcases (2 cells wide each) side by side, backs to a wall, starting at (x0, y0) and running along it. */
export function bookRow(x0: number, y0: number, n: number, face: Face, kind = 'bookcase'): MapProp[] {
  const out: MapProp[] = [], step = kind === 'bookcase' ? 2 : 1;
  for (let i = 0; i < n; i++) {
    if (face === 'n' || face === 's') out.push(Q(kind, x0 + step / 2 + i * step, y0, face));
    else out.push(Q(kind, x0, y0 + step / 2 + i * step, face));
  }
  return out;
}
/** A bar: counters (4 cells each) with stools in front. */
export function barSet(x0: number, y0: number, n: number, face: Face = 's'): MapProp[] {
  const out: MapProp[] = [];
  const sy = face === 's' ? 0.95 : -0.95;
  for (let i = 0; i < n; i++) {
    out.push(Q('counter', x0 + 2 + i * 4, y0, face));
    for (const dx of [0.6, 1.6, 2.6, 3.6]) out.push(Q('bar_stool', x0 + i * 4 + dx - 0.1, y0 + sy, face === 's' ? 'n' : 's'));
  }
  return out;
}
/** Theater seating: `rows` rows of `pieces` 4-seat benches, one cell of aisle between rows. */
export function seatRows(x0: number, y0: number, rows: number, pieces: number, face: Face = 'n'): MapProp[] {
  const out: MapProp[] = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < pieces; i++) out.push(Q('seats', x0 + 2 + i * 4, y0 + r * 2, face));
  return out;
}
/** Desk with a chair and a terminal on it. */
export function deskSet(cx: number, cy: number, face: Face = 's'): MapProp[] {
  const v = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[face];
  const opp: Record<Face, Face> = { n: 's', s: 'n', e: 'w', w: 'e' };
  return [Q('desk', cx, cy, face), Q('computer', cx - v[0] * 0.1, cy - v[1] * 0.1, face, { block: false }), Q('chair', cx + v[0] * 1.1, cy + v[1] * 1.1, opp[face])];
}
