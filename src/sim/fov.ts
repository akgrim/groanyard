/* Field of view: a visibility polygon from a point, by casting rays through the cell grid.
   Walls and closed doors block light. Used by the renderer for the darkness mask and flashlight. */
export function visibility(ox: number, oy: number, radius: number, cell: number, blocks: (cx: number, cy: number) => boolean, rays = 360, a0 = -Math.PI, a1 = Math.PI): number[] {
  const pts: number[] = [];
  for (let i = 0; i <= rays; i++) {
    const a = a0 + (a1 - a0) * (i / rays), dx = Math.cos(a), dy = Math.sin(a);
    pts.push(...castRay(ox, oy, dx, dy, radius, cell, blocks));
  }
  return pts;
}
/** DDA ray march through the grid. Returns the hit point (or the end of the radius). */
export function castRay(ox: number, oy: number, dx: number, dy: number, radius: number, cell: number, blocks: (cx: number, cy: number) => boolean): [number, number] {
  let cx = Math.floor(ox / cell), cy = Math.floor(oy / cell);
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
  const tDX = dx !== 0 ? Math.abs(cell / dx) : 1e9, tDY = dy !== 0 ? Math.abs(cell / dy) : 1e9;
  let tMX = dx !== 0 ? ((dx > 0 ? (cx + 1) * cell - ox : ox - cx * cell) / Math.abs(dx)) : 1e9;
  let tMY = dy !== 0 ? ((dy > 0 ? (cy + 1) * cell - oy : oy - cy * cell) / Math.abs(dy)) : 1e9;
  let t = 0;
  for (let guard = 0; guard < 400; guard++) {
    if (tMX < tMY) { t = tMX; tMX += tDX; cx += stepX; } else { t = tMY; tMY += tDY; cy += stepY; }
    if (t >= radius) return [ox + dx * radius, oy + dy * radius];
    if (blocks(cx, cy)) return [ox + dx * (t + 6), oy + dy * (t + 6)]; // peek a little into the wall face so walls are lit
  }
  return [ox + dx * radius, oy + dy * radius];
}
