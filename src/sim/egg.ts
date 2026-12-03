/* Meteor-wright easter egg: hold USE on each hidden rock. When all are active,
   a user-uploaded song (or a built-in placeholder tune) plays. */
export const EGG_NAME = 'Meteor-wright';
export const EGG_HOLD = 0.85;
export const DEFAULT_EGG_NEED = 3;

export interface EggSettings {
  name: string;
  need: number;
  song?: string;
  songName?: string;
  volume: number;
}

export function defaultEgg(): EggSettings {
  return { name: EGG_NAME, need: DEFAULT_EGG_NEED, volume: 0.6 };
}

export function parseEgg(raw: any): EggSettings {
  const d = defaultEgg();
  if (!raw || typeof raw !== 'object') return d;
  if (typeof raw.name === 'string' && raw.name.trim()) d.name = raw.name.trim().slice(0, 40);
  const n = Number(raw.need); if (Number.isFinite(n)) d.need = Math.max(1, Math.min(12, n | 0));
  const v = Number(raw.volume); if (Number.isFinite(v)) d.volume = Math.max(0, Math.min(1, v));
  if (typeof raw.song === 'string' && raw.song.startsWith('data:audio/') && raw.song.length < 16_000_000) d.song = raw.song;
  if (typeof raw.songName === 'string') d.songName = raw.songName.slice(0, 60);
  return d;
}

export function eggsNeeded(settings: EggSettings, placed: number): number {
  if (placed <= 0) return 0;
  return Math.min(settings.need || DEFAULT_EGG_NEED, placed);
}

export function allEggsFound(onCount: number, settings: EggSettings, placed: number): boolean {
  const n = eggsNeeded(settings, placed);
  return n > 0 && onCount >= n;
}
