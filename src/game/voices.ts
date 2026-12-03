/* Gunshot voice management (pure helpers, tested in tests/voices.test.ts). When a gun fires again before its last shot
   has died away, the old shot is faded out quickly instead of stacking on top of the new one (the "choppy / tinny" rapid
   fire problem). Also caps how many shots play at once and adds a little variation so repeats do not sound identical. */
export const STEAL_FADE_MS = 60;     // previous shot of the same gun fades out over this long (40-80 ms)
export const MAX_PER_GUN = 3;        // shots of one gun alive at once (including ones still fading)
export const MAX_GLOBAL = 6;         // shots alive at once, all guns
export const PITCH_VAR = 0.04;       // +-4 % playback rate
export const GAIN_VAR_DB = 1.5;      // +-1.5 dB

export interface ShotVoice { gun: string; start: number; fading?: boolean }

/** Which running shots to fade out (or hard-drop when over the caps) as a new shot of `gun` starts. */
export function stealPlan<T extends ShotVoice>(voices: T[], gun: string): { fade: T[]; drop: T[] } {
  const fade = voices.filter(v => v.gun === gun && !v.fading);
  const faded = new Set(fade);
  const drop: T[] = [];
  const alive = () => voices.filter(v => !drop.includes(v));
  // per gun: the new shot is one more, so at most MAX_PER_GUN - 1 may remain (oldest dropped first)
  const same = voices.filter(v => v.gun === gun).sort((a, b) => a.start - b.start);
  while (same.length > MAX_PER_GUN - 1) drop.push(same.shift()!);
  // global
  const all = alive().sort((a, b) => a.start - b.start);
  while (all.length > MAX_GLOBAL - 1) { const v = all.shift()!; if (!drop.includes(v)) drop.push(v); }
  return { fade: fade.filter(v => !drop.includes(v)), drop };
}

/** Linear fade gain at `tMs` into a fade that lasts `fadeMs` (1 -> 0). */
export const fadeGain = (tMs: number, fadeMs = STEAL_FADE_MS) => Math.max(0, Math.min(1, 1 - tMs / fadeMs));

/** Random playback rate and linear gain for one shot. rnd() in [0,1). */
export function shotVariation(rnd: () => number = Math.random): { rate: number; gain: number } {
  const rate = 1 + (rnd() * 2 - 1) * PITCH_VAR, db = (rnd() * 2 - 1) * GAIN_VAR_DB;
  return { rate, gain: Math.pow(10, db / 20) };
}
