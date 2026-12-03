/* Pure helpers for positional one-shots (tested in tests/spatial-audio.test.ts). */
export const SPATIAL_NEAR = 140, SPATIAL_FAR = 1100, SPATIAL_PAN_SPAN = 520, SPATIAL_MAX_VOICES = 3, SPATIAL_MIN_GAIN = 0.02;
export const smoothstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Full volume inside NEAR, an S-curve down to silence at FAR. */
export const spatialGain = (dist: number) => 1 - smoothstep(SPATIAL_NEAR, SPATIAL_FAR, dist);
/** Stereo pan from the source's left/right offset to the listener, -1 (left) .. 1 (right). */
export const spatialPan = (dx: number) => Math.max(-1, Math.min(1, dx / SPATIAL_PAN_SPAN));
/** Random variant, but never the same file three times in a row (at most one repeat). */
export function pickVariant(n: number, last: number[], rnd: () => number = Math.random): number {
  if (n <= 1) return 0;
  const banned = last.length >= 2 && last[last.length - 1] === last[last.length - 2] ? last[last.length - 1] : -1;
  let i = Math.floor(rnd() * n) % n;
  if (i === banned) i = (i + 1 + Math.floor(rnd() * (n - 1))) % n;
  return i;
}
/** Voice limiter: given the distances of the voices now playing and a new one, which to drop (-1 = drop the new one, null = keep all). */
export function voiceToDrop(playing: number[], newDist: number, max = SPATIAL_MAX_VOICES): number | null {
  if (playing.length < max) return null;
  let far = 0; for (let i = 1; i < playing.length; i++) if (playing[i] > playing[far]) far = i;
  return newDist >= playing[far] ? -1 : far;
}
