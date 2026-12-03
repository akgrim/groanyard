/* Blood hit-indicator plan: how many spray particles and decals to spawn.
   The scene draws them. gore=false skips all blood (sparks can still play). */

export interface BloodPlan {
  particles: number;
  speed: number;
  size: number;
  decalR: number;
  cone: number;
  colors: number[];
}

export function bloodPlan(opts: { gore: boolean; head?: boolean; kill?: boolean }): BloodPlan | null {
  if (!opts.gore) return null;
  const big = !!(opts.head || opts.kill);
  return {
    particles: big ? (opts.kill && opts.head ? 16 : 12) : 6,
    speed: big ? 190 : 110,
    size: big ? 3.4 : 2.2,
    decalR: big ? (opts.kill ? 16 : 12) : 7,
    cone: big ? 1.15 : 0.7,
    colors: opts.head ? [0x9a1010, 0xc42a2a, 0x5a0808] : [0x7a1010, 0x4a0808, 0xa01c1c]
  };
}

export function decalCap(quality: 'high' | 'low') { return quality === 'low' ? 28 : 56; }
