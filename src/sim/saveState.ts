/* Save and Quit (Dec 3, Artur). The deterministic sim keeps all of its game state in `world` (plain JSON data:
   players, zombies, boards, doors, power, box, traps, drops, RNG state, round timers...). Everything else on the
   Sim (nav fields, zones, reach maps) is derived from the level + world and is rebuilt on load. */
import { Level } from './level';
import { World } from './types';
import { Sim } from './sim';

export const SAVE_FORMAT = 1;

export function snapshotWorld(sim: Sim): World {
  const w = JSON.parse(JSON.stringify(sim.world)) as World;
  w.events = [];
  return w;
}

export function restoreSim(level: Level, world: World): Sim {
  const w = JSON.parse(JSON.stringify(world)) as World;
  w.events = w.events || [];
  w.navDirty = true;
  const sim = new Sim(level, w);
  sim.updateReach();
  return sim;
}
