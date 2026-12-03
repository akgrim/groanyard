/* Built-in Starter Pack texture index (procedurally generated sheets). */
import pack from '../data/starter-pack.json';
import { MapTexture } from './map';

export interface StarterTile { key: string; name: string; sheet: string; sx: number; sy: number; sw: number; sh: number; group: string }

const tiles = (pack as any).tiles as StarterTile[];
const sheets = (pack as any).sheets as Record<string, string>;

export const STARTER_TEXTURES: MapTexture[] = tiles.map((t, i) => ({
  id: i + 1, name: t.name, src: sheets[t.sheet] || ('starter-pack/' + t.sheet + '.png'),
  sx: t.sx, sy: t.sy, sw: t.sw, sh: t.sh
}));

export const TEX: Record<string, number> = {};
tiles.forEach((t, i) => { TEX[t.key] = i + 1; });

export function textureByKey(key: string): MapTexture | undefined {
  const id = TEX[key]; return id ? STARTER_TEXTURES[id - 1] : undefined;
}
