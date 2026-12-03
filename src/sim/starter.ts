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

/** Painted HD room textures (256 px, tileable). Each picture spans `rep` cells before it repeats. */
export const HD_TEXTURES: [string, string, number][] = [
  ['wall_brick', 'Theater brick wall', 2], ['lobby_carpet', 'Lobby carpet (deco)', 3], ['aisle_carpet', 'Aisle carpet', 2],
  ['stage_boards', 'Stage boards', 3], ['herringbone', 'Herringbone parquet', 2], ['cobble', 'Cobblestones', 2],
  ['deco_marble', 'Deco marble', 2], ['interro_concrete', 'Interrogation concrete', 3], ['diamond_plate', 'Diamond plate', 2]
];
for (const [key, name, rep] of HD_TEXTURES) {
  const id = STARTER_TEXTURES.length + 1;
  STARTER_TEXTURES.push({ id, name, src: 'assets/hd/tex_' + key + '.jpg', rep });
  TEX[key] = id;
}

export function textureByKey(key: string): MapTexture | undefined {
  const id = TEX[key]; return id ? STARTER_TEXTURES[id - 1] : undefined;
}
