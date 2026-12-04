/* Plain-data types for the simulation. Everything in World is JSON-safe, so a world can be saved,
   hashed, or sent over the network as-is. */

/** One player's input for one tick. Small integers only, so it packs into a few bytes online. */
export interface Cmd {
  mx: number;      // move x, -100..100
  my: number;      // move y, -100..100
  aim: number;     // aim angle in milliradians (-3142..3142)
  fire: number;    // 1 while firing
  use: number;     // 1 while the use/buy button is held (press = buy, hold = rebuild)
  reload: number;  // 1 on the tick reload was pressed
  swap: number;    // 1 on the tick swap was pressed
  nade: number;    // 1 on the tick the grenade pin is pulled (arm)
  aiming: number;  // 1 while the aim stick / cook-aim button is held
  power: number;   // 0..100 throw strength from aim-stick length (desktop default is mid-long)
  clay: number;    // 1 on the tick a claymore is placed
  knife: number;   // 1 on the tick a melee lunge was requested
  sprint: number;  // 1 while the sprint toggle is on
}
export const EMPTY_CMD: Cmd = { mx: 0, my: 0, aim: 0, fire: 0, use: 0, reload: 0, swap: 0, nade: 0, aiming: 0, power: 0, clay: 0, knife: 0, sprint: 0 };

export interface WeaponSlot { id: string; up: boolean; mag: number; res: number; upT: number }
export interface Player {
  id: number; name: string; x: number; y: number; f: number; r: number; ang: number; vx: number; vy: number;
  hp: number; maxhp: number; lastHurt: number; inv: number;
  /** the hammer clicked on an empty mag: reload as soon as the click is done */
  clickReload?: boolean;
  downed: boolean; downT: number; selfRevive: boolean; bleedT: number; reviveBy: number; reviveT: number; out: boolean;
  weapons: WeaponSlot[]; cur: number; reloadT: number; fireCd: number; prevFire: number; burstLeft: number; perks: Record<string, number>;
  points: number; score: number; kills: number; prevUse: number; repT: number; repairPts: number; moving: boolean; firedT: number;
  nades: number; nadeArmed: boolean; cookT: number; prevAiming: number; nadeKind?: 'sticky' | 'chimp'; /** AO: Clangin' Chimps held */ chimps?: number;
  claymores: number; clayOwned: boolean;
  howie: boolean;
  /** character variant 0-3 (look + colour); unique within an online game */
  /** dry-fire clicks played during the current trigger pull */
  emptyN?: number;
  crew?: number;
  /** online: nobody controls this player right now (left, or absent from a saved game); stays out until taken over */
  gone?: boolean;
  /** seconds of electric-trap shock left (slows movement) */
  shockT?: number;
}
export type ZType = 'walker' | 'brute' | 'skitter' | 'gremlin';
export type ZState = 'out' | 'tear' | 'enter' | 'in';
export type SpeedTier = 'walk' | 'run' | 'sprint';
export interface Zombie {
  id: number; type: ZType; x: number; y: number; f: number; r: number; ang: number; vx: number; vy: number;
  hp: number; maxhp: number; speed: number; dmg: number; pts: number; pressure: number;
  state: ZState; win: number; tear: number; tearT: number; attackT: number; /** the instant-attack roll for this approach has been made */ atkRolled?: boolean; swipe: number; hitT: number;
  flank: boolean; stuckT: number; /** AU: best path distance so far + seconds without getting closer */ pdBest?: number; pdT?: number; stuckN?: number; gassed?: boolean; ancX?: number; ancY?: number; ancT?: number; offT?: number; jitterT: number; jx: number; jy: number; kx: number; ky: number; lastX: number; lastY: number;
  tier: SpeedTier; hasLegs: boolean; crawling: boolean; dieT: number; variant: number; spedUp: boolean;
}
export interface Nade {
  id: number; owner: number; x: number; y: number; z: number; f: number;
  vx: number; vy: number; vz: number; fuse: number; rest: boolean;
  kind: 'sticky' | 'chimp' | 'bolt'; stuck: number; /** AO: a landed chimp clanging (zombies go to it) */ lure?: boolean;
}
export interface Mine {
  id: number; owner: number; x: number; y: number; f: number; ang: number; t: number; beep: boolean;
}
export interface Bullet { id: number; owner: number; x: number; y: number; f: number; vx: number; vy: number; dmg: number; pierce: number; splash: number; life: number; hits: number[]; up: boolean; /** AP: crossbow bolt (sticks, then explodes) */ bolt?: boolean }
export interface Drop { id: number; type: string; x: number; y: number; f: number; t: number }
export interface SimEvent { type: string; x?: number; y?: number; f?: number; a?: number; b?: number; s?: string; p?: number }

export interface World {
  version: 1; seed: number; rng: number; tick: number; time: number; mode: 'play' | 'over';
  round: number; roundState: 'break' | 'active'; breakT: number; special: boolean;
  toSpawn: number; spawned: number; brutesLeft: number; dropsRound: number; dropCredit: number; dropThresh: number; nextDogRound: number; dogRounds: number;
  dir: { phase: 'build' | 'peak' | 'relax'; phaseT: number; spawnCd: number; pressure: number; budget: number };
  players: Player[]; zombies: Zombie[]; bullets: Bullet[]; nades: Nade[]; mines: Mine[]; drops: Drop[];
  doorsOpen: boolean[]; boards: number[]; winActive: boolean[]; power: boolean;
  crate: { station: number; state: 'idle' | 'spin' | 'ready' | 'flee'; t: number; weapon: string; icon: string; tick: number; owner: number; uses: number; moves?: number; hintF: number; hintX: number; hintY: number };
  fx: { twice: number; onetap: number; firesale: number };
  nextId: number; navDirty: boolean; navT: number; navKey: string;
  events: SimEvent[];
  eggs: { id: number; x: number; y: number; f: number; on: boolean; hold: number }[];
  eggDone: boolean;
  feels: { id: number; x: number; y: number; f: number; on: boolean; hold: number }[];
  feelDone: boolean;
  papThreatT: number;
  traps: { on: boolean; t: number; cd: number; hit: number; fire?: number }[];
  gases: { x: number; y: number; f: number; t: number; r: number }[];
  lastDrop: string;
  boxMoved: boolean;
  tele: { phase: 'idle' | 'await_pad' | 'ready' | 'windup' | 'away' | 'eeroom' | 'cooldown'; t: number; hold: number; owner: number; pads?: number };
  inPap: boolean;
  /** Wonder Waffe spoof unlocked for this game (title-room lockers). Host only; the box is rolled on the host. */
  waffe?: boolean;
}

