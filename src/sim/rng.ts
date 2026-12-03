/* Seeded random numbers (mulberry32). The whole state is one 32-bit int, stored in the world,
   so a saved or networked world continues with exactly the same random sequence. */
export interface RngHolder { rng: number }

export function rand(h: RngHolder): number {
  let t = (h.rng = (h.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function randRange(h: RngHolder, a: number, b: number): number { return a + rand(h) * (b - a); }
export function randInt(h: RngHolder, n: number): number { return Math.floor(rand(h) * n); }
export function pick<T>(h: RngHolder, list: readonly T[]): T { return list[randInt(h, list.length)]; }
