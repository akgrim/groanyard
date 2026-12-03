/* BO1 zone manager (_zombiemode_zone_manager.gsc), derived from the map instead of hand-placed zone volumes:
   a zone is a stretch of walkable cells bounded by walls and DOORS (stairs join floors into the same zone).
   Each door links the zones on its sides (add_adjacent_zone, two-way: our maps have no one-way flags).
   Active zones = every zone a player stands in (is_occupied) + zones linked to one of those by an OPEN door.
   Only windows / spawn points inside active zones are used (level.enemy_spawns). */
import { CODE } from './map';
import { Level, cellAt, cellOf } from './level';

export interface ZoneMap {
  /** per floor, per cell: zone id or -1 (walls, windows, door cells) */
  of: Int32Array[];
  count: number;
  /** per door: the zone ids it connects */
  doorZones: number[][];
  /** per window: zone of its inside cell, or -1 */
  winZone: number[];
}

const walkCode = (k: number) => k === CODE.walk || k === CODE.stairs || k === CODE.zspawn || k === CODE.pspawn;

export function buildZones(lv: Level): ZoneMap {
  const of = lv.floors.map(F => new Int32Array(F.cols * F.rows).fill(-1));
  let count = 0;
  for (let f = 0; f < lv.floors.length; f++) {
    const F = lv.floors[f];
    for (let start = 0; start < F.cols * F.rows; start++) {
      if (of[f][start] >= 0 || !walkCode(F.grid[start])) continue;
      const id = count++; of[f][start] = id;
      const st: [number, number][] = [[f, start]];
      while (st.length) {
        const [ff, c] = st.pop()!, G = lv.floors[ff], cx = c % G.cols, cy = (c - cx) / G.cols;
        if (G.stairOf[c] >= 0) {
          const s = lv.stairs[G.stairOf[c]], o = s.f === ff ? s.to : s.f, oi = cellAt(lv.floors[o], cx, cy);
          if (oi >= 0 && of[o][oi] < 0 && walkCode(lv.floors[o].grid[oi])) { of[o][oi] = id; st.push([o, oi]); }
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = cellAt(G, cx + dx, cy + dy);
          if (ni >= 0 && of[ff][ni] < 0 && walkCode(G.grid[ni])) { of[ff][ni] = id; st.push([ff, ni]); }
        }
      }
    }
  }
  const doorZones = lv.doors.map(d => {
    const F = lv.floors[d.f], set = new Set<number>();
    for (const [x, y] of d.cells) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = cellAt(F, x + dx, y + dy); if (ni >= 0 && of[d.f][ni] >= 0) set.add(of[d.f][ni]);
    }
    return [...set];
  });
  const winZone = lv.windows.map(win => { const i = cellOf(lv.floors[win.f], win.inX, win.inY); return i >= 0 ? of[win.f][i] : -1; });
  return { of, count, doorZones, winZone };
}

/** Zone at a point; a player standing in an open doorway counts as being in every zone that door touches. */
export function zoneAt(zm: ZoneMap, lv: Level, f: number, x: number, y: number): number[] {
  const F = lv.floors[f]; if (!F) return [];
  const i = cellOf(F, x, y); if (i < 0) return [];
  if (zm.of[f][i] >= 0) return [zm.of[f][i]];
  const d = F.doorOf[i]; if (d >= 0) return zm.doorZones[d] || [];
  // standing on a window/wall edge: nearest neighbouring zone
  const cx = i % F.cols, cy = (i - cx) / F.cols;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = cellAt(F, cx + dx, cy + dy); if (ni >= 0 && zm.of[f][ni] >= 0) return [zm.of[f][ni]]; }
  return [];
}

/** Occupied zones plus their neighbours through open doors. */
export function activeZones(zm: ZoneMap, lv: Level, players: { f: number; x: number; y: number }[], doorsOpen: boolean[]): Uint8Array {
  const act = new Uint8Array(zm.count), occ = new Uint8Array(zm.count);
  for (const p of players) for (const z of zoneAt(zm, lv, p.f, p.x, p.y)) { occ[z] = 1; act[z] = 1; }
  zm.doorZones.forEach((zs, d) => {
    if (!doorsOpen[d]) return;
    if (zs.some(z => occ[z])) for (const z of zs) act[z] = 1;
  });
  return act;
}
