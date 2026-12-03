/* Film Feels: a spoof of Kino der Toten's hidden film reels. Hold USE on each reel.
   Collecting all of them does not play a movie — it makes the Pack-a-Lunch teleporter
   free, with no cooldown, and every trip restocks ammo and equipment. */
export const FEEL_NAME = 'Film Feel';
export const FEEL_HOLD = 0.85;
export const DEFAULT_FEEL_NEED = 3;

export interface FeelSettings {
  name: string;
  need: number;
}

export function defaultFeel(): FeelSettings {
  return { name: FEEL_NAME, need: DEFAULT_FEEL_NEED };
}

export function parseFeel(raw: any): FeelSettings {
  const d = defaultFeel();
  if (!raw || typeof raw !== 'object') return d;
  if (typeof raw.name === 'string' && raw.name.trim()) d.name = raw.name.trim().slice(0, 40);
  const n = Number(raw.need); if (Number.isFinite(n)) d.need = Math.max(1, Math.min(12, n | 0));
  return d;
}

export function feelsNeeded(settings: FeelSettings | undefined, placed: number): number {
  if (placed <= 0) return 0;
  return Math.min((settings && settings.need) || DEFAULT_FEEL_NEED, placed);
}

export function allFeelsFound(onCount: number, settings: FeelSettings | undefined, placed: number): boolean {
  const n = feelsNeeded(settings, placed);
  return n > 0 && onCount >= n;
}
