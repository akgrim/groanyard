import { describe, it, expect } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildLevel } from '../src/sim/level';
import { houseMap, kenoMap, BUILTIN_MAPS } from '../src/sim/maps';
import { D, perkCost, PERKS, BOX_COST, PAP_COST } from '../src/sim/data';
import { PRESET_GUNS } from '../src/sim/weapons';
import { rollBox, defaultBox, pickOtherBox } from '../src/sim/box';
import { expandCells, paintSub, fineLogic, SUB } from '../src/sim/subgrid';
import { CELL as C, CODE } from '../src/sim';
import { buildCollision } from '../src/sim/collide';
import { swapLayer } from '../src/editor/layers';

describe('BO1-style health, counts, delay, prices', () => {
  const sim = Sim.create(buildLevel(houseMap()), 1);
  it('health is 150 + 100 through round 9, then hp += int(hp*0.1) from round 10 (T5 ai_calculate_health)', () => {
    const expectHp = [0, 150, 250, 350, 450, 550, 650, 750, 850, 950, 1045, 1150, 1265, 1391, 1530];
    // round 12: floor(950*1.1^3)=1264.5 -> 1264; wiki lists 1264. Some tables say 1265.
    expect(sim.zombieHp(1)).toBe(150);
    expect(sim.zombieHp(9)).toBe(950);
    expect(sim.zombieHp(10)).toBe(1045);
    // the script truncates each round, so these sit just under floor(950*1.1^n) tables (2710 / 7030)
    expect(sim.zombieHp(20)).toBe(2701);
    expect(sim.zombieHp(30)).toBe(7000);
  });
  it('solo zombie count follows the wiki early-round and post-10 formulas', () => {
    expect(sim.roundCount(1, 1)).toBe(6);
    expect(sim.roundCount(2, 1)).toBe(8);
    expect(sim.roundCount(3, 1)).toBe(13);
    expect(sim.roundCount(4, 1)).toBe(18);
    expect(sim.roundCount(5, 1)).toBe(24);
    expect(sim.roundCount(10, 1)).toBe(33);
    expect(sim.roundCount(20, 1)).toBe(60);
    expect(sim.roundCount(30, 1)).toBe(105);
  });
  it('spawn delay starts at 2s and is ×0.95 per round, floored at 0.08', () => {
    expect(sim.spawnDelay(1)).toBeCloseTo(2, 5);
    expect(sim.spawnDelay(2)).toBeCloseTo(1.9, 5);
    // GSC order: multiply while > 0.08, so round 64 dips to 0.079, then snaps to 0.08
    expect(sim.spawnDelay(64)).toBeCloseTo(0.079, 3);
    expect(sim.spawnDelay(65)).toBe(0.08);
    expect(sim.spawnDelay(80)).toBe(0.08);
  });
  it('perk, box and Pack-a-Lunch prices match the roster', () => {
    expect(perkCost('ironhide', 1)).toBe(2500);
    expect(perkCost('quickhands', 1)).toBe(3000);
    expect(perkCost('rapidpulse', 1)).toBe(2000);
    expect(perkCost('secondwind', 1)).toBe(500);
    expect(perkCost('secondwind', 2)).toBe(1500);
    expect(BOX_COST).toBe(950);
    expect(PAP_COST).toBe(5000);
    expect(PERKS.ironhide.name).toMatch(/Jugger-Nog/);
    expect(PERKS.quickhands.name).toMatch(/Speedy Cola/);
    expect(PERKS.rapidpulse.name).toMatch(/Double Tapioca/);
    expect(PERKS.secondwind.name).toMatch(/Quick Re-Vive/);
  });
  it('wonder weapons use spoof names, not official titles', () => {
    const names = Object.values(PRESET_GUNS).map(g => g.name + ' ' + g.up).join(' | ');
    expect(names).toMatch(/Ray Gum/);
    expect(names).toMatch(/Thunder Gunk/);
    expect(names).toMatch(/Wunderwaffle/);
    expect(names).not.toMatch(/Ray Gun[^G]|Thundergun|Wunderwaffe|Pack-a-Punch|Juggernog|Speed Cola|Double Tap[^i]/);
  });
});

describe('mystery box rolls', () => {
  it('is deterministic for a seed and relocates to a different spot', () => {
    const guns = ['m14', 'mp5k', 'raygum'];
    const cfg = defaultBox();
    cfg.weights = { m14: 10, mp5k: 10, raygum: 10 };
    cfg.teddyMinUses = 100;
    const h = { rng: 12345 };
    const a = rollBox(h, cfg, 0, guns, true);
    const h2 = { rng: 12345 };
    const b = rollBox(h2, cfg, 0, guns, true);
    expect(a).toEqual(b);
    expect(a.type).toBe('gun');
    const spots = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const h3 = { rng: 99 };
    const next = pickOtherBox(h3, spots, 2);
    expect(next).not.toBe(2);
    expect([1, 3]).toContain(next);
  });
  it('can roll a teddy bear after the minimum uses', () => {
    const cfg = defaultBox();
    cfg.teddyMinUses = 0;
    cfg.teddyChance = 1;
    const r = rollBox({ rng: 1 }, cfg, 5, ['m14'], true);
    expect(r).toEqual({ type: 'teddy' });
  });
});

describe('sub-block collision', () => {
  it('a half-cell wall blocks a body that a full walk cell would not', () => {
    const cols = 4, rows = 4;
    const cells = new Uint8Array(cols * rows);
    const sub = expandCells(cells, cols, rows);
    // paint the right half of cell (1,1) as wall
    paintSub(sub, cols, rows, 1 * C + C * 0.6, 1 * C + C * 0.5, 4, CODE.wall);
    const doorOf = new Int16Array(cols * rows).fill(-1);
    const fine = fineLogic(sub, cols, rows, doorOf);
    const col = buildCollision([fine], C / SUB)[0];
    const painted = [...fine.grid].filter(v => v === CODE.wall).length;
    expect(painted).toBe(16); // half-cell = 4×4 sub-cells
    const left = fine.grid[(1 * SUB + 5) * fine.cols + (1 * SUB + 1)];
    const right = fine.grid[(1 * SUB + 5) * fine.cols + (1 * SUB + 6)];
    expect(left).toBe(CODE.walk);
    expect(right).toBe(CODE.wall);
    expect(col.body.length).toBeGreaterThan(0);
  });
});

describe('editor layer swap', () => {
  it('remembers the last tool on each layer', () => {
    const a = swapLayer('logic', 'place', { paint: 'paint', logic: 'select' });
    expect(a.layer).toBe('paint');
    expect(a.tool).toBe('paint');
    expect(a.mem.logic).toBe('place');
    const b = swapLayer(a.layer, 'pan', a.mem);
    expect(b.layer).toBe('logic');
    expect(b.tool).toBe('place');
  });
});

describe('Keno der Toten', () => {
  it('is the default map and includes every machine', () => {
    expect(BUILTIN_MAPS[0].id).toBe('keno');
    const lv = buildLevel(kenoMap());
    expect(lv.floors.length).toBe(3);
    expect(lv.windows.length).toBeGreaterThanOrEqual(2);
    expect(lv.doors.length).toBeGreaterThanOrEqual(5);
    expect(lv.stairs.length).toBeGreaterThanOrEqual(1);
    const kinds = lv.stations.map(s => s.kind);
    expect(kinds).toContain('gun');
    expect(kinds).toContain('perk');
    expect(kinds).toContain('power');
    expect(kinds).toContain('bench');
    expect(kinds.filter(k => k === 'crate').length).toBeGreaterThanOrEqual(4);
    expect(lv.pspawn.f).toBe(0);
  });
});

import { gridSlices, manualRect, canvasToImage } from '../src/editor/crop';
import { EditorModel, newMap } from '../src/editor/model';
import { parseMap } from '../src/sim/map';

describe('texture crop picker', () => {
  it('grid-slices a sheet into equal tiles and ignores leftover edges', () => {
    expect(gridSlices(256, 128, 64)).toHaveLength(8);
    expect(gridSlices(256, 128, 64)[0]).toEqual({ sx: 0, sy: 0, sw: 64, sh: 64 });
    expect(gridSlices(256, 128, 64)[4]).toEqual({ sx: 0, sy: 64, sw: 64, sh: 64 });
    expect(gridSlices(200, 64, 64)).toEqual([
      { sx: 0, sy: 0, sw: 64, sh: 64 },
      { sx: 64, sy: 0, sw: 64, sh: 64 },
      { sx: 128, sy: 0, sw: 64, sh: 64 }
    ]);
    expect(gridSlices(16, 16, 32)).toEqual([{ sx: 0, sy: 0, sw: 16, sh: 16 }]);
    expect(gridSlices(0, 0, 16)).toEqual([]);
  });
  it('caps a huge grid at 200 tiles', () => {
    expect(gridSlices(2048, 2048, 8).length).toBe(200);
  });
  it('draws a manual rectangle clipped to the sheet', () => {
    expect(manualRect(10, 10, 40, 50, 100, 80)).toEqual({ sx: 10, sy: 10, sw: 30, sh: 40 });
    expect(manualRect(90, 70, 120, 90, 100, 80)).toEqual({ sx: 90, sy: 70, sw: 10, sh: 10 });
    expect(manualRect(-8, -4, 12, 8, 64, 64)).toEqual({ sx: 0, sy: 0, sw: 12, sh: 8 });
    expect(manualRect(5, 5, 5, 5, 64, 64)).toEqual({ sx: 5, sy: 5, sw: 1, sh: 1 });
    expect(manualRect(0, 0, 10, 10, 0, 0)).toBeNull();
  });
  it('maps a pointer on the preview canvas back to image pixels', () => {
    expect(canvasToImage(50, 25, 100, 50, 200, 100)).toEqual({ x: 100, y: 50 });
    expect(canvasToImage(-10, 80, 100, 50, 200, 100)).toEqual({ x: 0, y: 100 });
  });
  it('adds sliced tiles to the map so they paint and export', () => {
    const m = new EditorModel(newMap(8, 8));
    const src = 'data:image/png;base64,AAAA';
    const ids = m.addSlices(src, 'Sheet', gridSlices(128, 64, 64));
    expect(ids).toHaveLength(2);
    const tiles = m.textures().filter(t => ids.includes(t.id));
    expect(tiles[0]).toMatchObject({ name: 'Sheet 1', src, sx: 0, sy: 0, sw: 64, sh: 64 });
    expect(tiles[1]).toMatchObject({ name: 'Sheet 2', src, sx: 64, sy: 0, sw: 64, sh: 64 });
    const raw = JSON.parse(m.toJSON());
    expect(raw.textures.some((t: any) => t.name === 'Sheet 1' && t.sw === 64)).toBe(true);
  });
});

describe('custom guns and sprites', () => {
  it('adds a new custom gun (not just an edit of a preset)', () => {
    const m = new EditorModel(newMap(8, 8));
    const id = m.addCustomGun('Pocket popper');
    expect(id).toMatch(/pocket/);
    expect(m.guns()[id].name).toBe('Pocket popper');
    expect(PRESET_GUNS[id]).toBeUndefined();
    m.removeGun(id);
    expect(m.guns()[id]).toBeUndefined();
  });
  it('stores a gun PNG on the gun, exports it with the map, and reloads it', () => {
    const m = new EditorModel(newMap(8, 8));
    const id = m.addCustomGun('Painted iron');
    const src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    m.setGunSprite(id, src);
    expect(m.guns()[id].sprite).toBe(src);
    const raw = JSON.parse(m.toJSON());
    expect(raw.guns[id].sprite).toBe(src);
    const again = new EditorModel(parseMap(raw));
    expect(again.guns()[id].sprite).toBe(src);
    m.setGunSprite(id, null);
    expect(m.guns()[id].sprite).toBeUndefined();
  });
});

import { bloodPlan, decalCap } from '../src/game/blood';
import { gunClass, heldLayout, heldPose } from '../src/game/gunArt';
import { propPolys, propCoverOf, cellProp, PROP_DEFS, parseProps } from '../src/sim/props';
import { parseEgg, defaultEgg, eggsNeeded, allEggsFound, EGG_HOLD, EGG_NAME } from '../src/sim/egg';
import { pointInPoly } from '../src/sim/collide';
import { navAt } from '../src/sim/level';
import { serializeMap } from '../src/sim/map';
import { UPGRADE_SECONDS, START_WEAPON } from '../src/sim/data';
import { EMPTY_CMD, makeCmd } from '../src/sim';
import { TRAP_COST, TRAP_ON, TRAP_CD, inTrap } from '../src/sim/traps';
import { PAP_ROOM_SECONDS, TELE_COOLDOWN, TELE_LINK_HOLD, TELE_DELAY } from '../src/sim/tele';
import { GREMLIN_NAME, GAS_SECONDS } from '../src/sim/power';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('blood and gore', () => {
  it('plans no blood when gore is off', () => {
    expect(bloodPlan({ gore: false, head: true, kill: true })).toBeNull();
  });
  it('uses a bigger spray and decal on headshots and kills', () => {
    const body = bloodPlan({ gore: true })!;
    const head = bloodPlan({ gore: true, head: true })!;
    const kill = bloodPlan({ gore: true, kill: true })!;
    expect(head.particles).toBeGreaterThan(body.particles);
    expect(kill.decalR).toBeGreaterThan(body.decalR);
    expect(decalCap('low')).toBeLessThan(decalCap('high'));
  });
});

describe('held weapons', () => {
  it('classifies preset guns and sizes the held sprite by class', () => {
    expect(gunClass('m1911')).toBe('pistol');
    expect(gunClass('mp5k')).toBe('smg');
    expect(gunClass('commando')).toBe('rifle');
    expect(gunClass('olympia')).toBe('shotgun');
    expect(gunClass('rpk')).toBe('lmg');
    expect(gunClass('l96a1')).toBe('sniper');
    expect(gunClass('m72_law')).toBe('launcher');
    expect(gunClass('raygum')).toBe('wonder');
    expect(heldLayout('pistol').hands).toBe(1);
    expect(heldLayout('rifle').hands).toBe(2);
    expect(heldLayout('sniper').barrel).toBeGreaterThan(heldLayout('pistol').barrel);
    const still = heldPose(0, 'rifle', 0, 0);
    const kick = heldPose(0, 'rifle', 0.1, 0);
    expect(kick.hx).toBeLessThan(still.hx); // recoil pulls back along +x aim
  });
});

describe('props', () => {
  it('solid props block body and bullets; low cover lets bullets through; flats do neither', () => {
    const table = cellProp('table', 2, 2);
    const bag = cellProp('sandbag', 3, 3);
    const rug = cellProp('rug', 4, 4);
    expect(propCoverOf(table)).toBe('solid');
    expect(propCoverOf(bag)).toBe('low');
    expect(propCoverOf(rug)).toBe('none');
    expect(propPolys([table], 'body').length).toBe(1);
    expect(propPolys([table], 'bullet').length).toBe(1);
    expect(propPolys([bag], 'body').length).toBe(1);
    expect(propPolys([bag], 'bullet').length).toBe(0);
    expect(propPolys([rug], 'body').length).toBe(0);
    const p = propPolys([table], 'body')[0];
    expect(pointInPoly(table.x, table.y, p.verts)).toBe(true);
    const off = { ...table, block: false as const };
    expect(propCoverOf(off)).toBe('none');
    expect(parseProps([{ kind: 'nope', x: 1, y: 1 }])).toEqual([]);
    expect(Object.keys(PROP_DEFS).length).toBeGreaterThan(20);
  });
});

describe('Meteor-wright easter egg', () => {
  it('defaults to three rocks and a parody name', () => {
    const d = defaultEgg();
    expect(d.name).toBe(EGG_NAME);
    expect(d.need).toBe(3);
    expect(eggsNeeded(d, 3)).toBe(3);
    expect(eggsNeeded(d, 1)).toBe(1);
    expect(allEggsFound(2, d, 3)).toBe(false);
    expect(allEggsFound(3, d, 3)).toBe(true);
    expect(EGG_HOLD).toBeGreaterThan(0.5);
  });
  it('parses a song data URL and rejects oversized junk', () => {
    const e = parseEgg({ need: 4, volume: 0.2, song: 'data:audio/mpeg;base64,AAAA', songName: 'Jam' });
    expect(e.need).toBe(4);
    expect(e.volume).toBe(0.2);
    expect(e.song).toContain('data:audio');
    expect(parseEgg({ song: 'http://evil.example/x.mp3' }).song).toBeUndefined();
  });
  it('hides three Meteor-wrights on Keno and they travel with the map file', () => {
    const map = kenoMap();
    const eggs = map.floors.flatMap(f => (f.objects || []).filter(o => o.t === 'egg'));
    expect(eggs).toHaveLength(3);
    expect(map.egg?.need).toBe(3);
    const raw = JSON.parse(serializeMap(map));
    const again = parseMap(raw);
    expect(again.floors.flatMap(f => (f.objects || []).filter(o => o.t === 'egg'))).toHaveLength(3);
    expect(again.egg?.need).toBe(3);
  });
});

describe('Keno der Toten stays fully reachable with props', () => {
  it('with every door open, spawn can reach all stations, eggs, stairs and window insides', () => {
    const map = kenoMap();
    const lv = buildLevel(map);
    expect(lv.eggs.length).toBe(3);
    expect((map.floors[0].props || []).length).toBeGreaterThan(20);
    const open = lv.doors.map(() => true);
    const walk = (F: typeof lv.floors[0], i: number) => !!F.navWalk[i] || (F.navDoorOf[i] >= 0 && open[F.navDoorOf[i]]);
    const reach = (F: typeof lv.floors[0], sx: number, sy: number) => {
      const start = navAt(F, sx, sy);
      const seen = new Uint8Array(F.navWalk.length);
      const st = [start];
      if (start < 0) return seen;
      seen[start] = 1;
      while (st.length) {
        const i = st.pop()!, x = i % F.navCols, y = (i - x) / F.navCols;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, j = ny * F.navCols + nx;
          if (nx < 0 || ny < 0 || nx >= F.navCols || ny >= F.navRows || seen[j] || !walk(F, j)) continue;
          seen[j] = 1; st.push(j);
        }
      }
      return seen;
    };
    const seen0 = reach(lv.floors[0], lv.pspawn.x, lv.pspawn.y);
    expect(seen0[navAt(lv.floors[0], lv.pspawn.x, lv.pspawn.y)]).toBe(1);
    for (const s of lv.stations.filter(s => s.f === 0)) {
      const i = navAt(lv.floors[0], s.x, s.y);
      expect(seen0[i]).toBe(1);
    }
    for (const e of lv.eggs.filter(e => e.f === 0)) {
      expect(seen0[navAt(lv.floors[0], e.x, e.y)]).toBe(1);
    }
    const stair = lv.stairs.find(s => s.f === 0);
    expect(stair).toBeTruthy();
    const sx = (stair!.x + stair!.w / 2) * C, sy = (stair!.y + stair!.h / 2) * C;
    expect(seen0[navAt(lv.floors[0], sx, sy)]).toBe(1);
    const seen1 = reach(lv.floors[1], sx, sy);
    // Pack-a-Lunch sits in a sealed projector room, reached only by the teleporter (Kino flow).
    for (const s of lv.stations.filter(s => s.f === 1 && s.kind !== 'bench')) {
      expect(seen1[navAt(lv.floors[1], s.x, s.y)]).toBe(1);
    }
    expect(lv.papSpot).toBeTruthy();
    expect(lv.papSpot!.f).toBe(2);
    expect(lv.pit).toBeTruthy();
    expect(lv.pit!.f).toBe(2);
    expect(lv.sideSpot).toBeTruthy();
    for (const e of lv.eggs.filter(e => e.f === 1)) {
      expect(seen1[navAt(lv.floors[1], e.x, e.y)]).toBe(1);
    }
  });
});

describe('sound manifest', () => {
  const man = JSON.parse(readFileSync(resolve(__dirname, '../public/assets/sounds/manifest.json'), 'utf8'));
  it('lists unique IDs and matching ogg+mp3 files', () => {
    const ids = Object.keys(man.sounds);
    expect(ids.length).toBeGreaterThan(100);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('sfx_gun_m1911_fire');
    expect(ids).toContain('sfx_teddy_laugh');
    expect(ids).toContain('sfx_dog_round_start');
    expect(ids).toContain('mus_egg_placeholder');
    expect(ids).toContain('sfx_trap_start');
    expect(ids).toContain('sfx_tele_use');
    expect(ids).toContain('sfx_gremlin_gas');
    expect(ids).toContain('sfx_powerup_firesale');
    expect(man.sounds.sfx_gun_m1911_fire.channels).toBe('mono');
    expect(man.sounds.mus_egg_placeholder.channels).toBe('stereo');
    const fs = require('node:fs');
    const missing = ids.filter(id => !fs.existsSync(resolve(__dirname, '../public/assets/sounds/' + id + '.ogg')) || !fs.existsSync(resolve(__dirname, '../public/assets/sounds/' + id + '.mp3')));
    expect(missing).toEqual([]);
  });
});


describe('Keno power, traps, teleporter and Gas Gremlins', () => {
  it('follows Kino-style flow: power-gated curtain, stage switch, teleporter, traps, gremlin consequence', () => {
    const map = kenoMap();
    expect(map.power?.consequence).toBe('gremlin');
    const curtain = map.floors[0].doors.find(d => d.power);
    expect(curtain).toBeTruthy();
    expect(curtain!.name.toLowerCase()).toMatch(/curtain|foyer|theater/);
    const traps = map.floors.flatMap(f => (f.objects || []).filter(o => o.t === 'trap'));
    expect(traps.length).toBeGreaterThanOrEqual(3);
    expect(map.floors[0].objects.some(o => o.t === 'power')).toBe(true);
    expect(map.floors[0].objects.some(o => o.t === 'pad')).toBe(true);
    expect(map.floors[0].objects.some(o => o.t === 'tel')).toBe(true);
    const raw = JSON.parse(serializeMap(map));
    const again = parseMap(raw);
    expect(again.power?.consequence).toBe('gremlin');
    expect(again.floors[0].doors.some(d => d.power)).toBe(true);
    const lv = buildLevel(map);
    expect(lv.traps.length).toBeGreaterThanOrEqual(3);
    expect(lv.telePad).toBeTruthy();
    expect(lv.teleStage).toBeTruthy();
    expect(lv.papSpot).toBeTruthy();
    expect(lv.doors.some(d => d.power)).toBe(true);
  });

  it('power-gated doors stay shut until the switch is flipped, then open for free', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 1);
    const w = sim.world, lv = sim.level;
    const gated = lv.doors.filter(d => d.power);
    expect(gated.length).toBeGreaterThan(0);
    for (const d of gated) expect(w.doorsOpen[d.id]).toBe(false);
    expect(w.power).toBe(false);
    const p = w.players[0];
    p.x = lv.stations.find(s => s.kind === 'power')!.x;
    p.y = lv.stations.find(s => s.kind === 'power')!.y;
    p.f = lv.stations.find(s => s.kind === 'power')!.f;
    const pr = sim.prompt(p);
    expect(pr?.kind).toBe('power');
    expect(pr?.can).toBe(true);
    p.prevUse = 0;
    sim.step([makeCmd(0, 0, 0, false, true, false, false)]);
    expect(w.power).toBe(true);
    for (const d of gated) expect(w.doorsOpen[d.id]).toBe(true);
  });

  it('Gas Gremlins leave a gas cloud, and only start after power', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 7);
    const w = sim.world;
    expect(sim.level.power.consequence).toBe('gremlin');
    const z = sim.spawnZombie('gremlin');
    expect(z).toBeTruthy();
    expect(z!.type).toBe('gremlin');
    expect(GREMLIN_NAME.length).toBeGreaterThan(3);
    const before = w.gases.length;
    sim.killZombie(z!, w.players[0], 'torso');
    expect(w.gases.length).toBe(before + 1);
    expect(w.gases[0].t).toBeCloseTo(GAS_SECONDS, 5);
  });

  it('electric traps need power, cost 1000, stay on ~25s, cool down ~60s, and kill zombies', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 3);
    const w = sim.world, lv = sim.level, p = w.players[0];
    expect(lv.traps.length).toBeGreaterThan(0);
    const tr = lv.traps[0];
    expect(tr.cost || TRAP_COST).toBe(1000);
    p.x = tr.x * 40 + 20; p.y = tr.y * 40 + 20; p.f = tr.f; // C is 40 on Keno
    // without power the trap cannot be bought
    let pr = sim.prompt(p);
    // may prompt a nearby door instead; force the trap prompt
    const tp = sim.trapPrompt(p, 0);
    expect(tp.can).toBe(false);
    w.power = true;
    p.points = 5000;
    const tp2 = sim.trapPrompt(p, 0);
    expect(tp2.can).toBe(true);
    expect(tp2.cost).toBe(TRAP_COST);
    sim.doAction(p, tp2);
    expect(w.traps[0].on).toBe(true);
    expect(w.traps[0].t).toBeCloseTo(TRAP_ON, 5);
    const z = sim.spawnZombie('walker');
    expect(z).toBeTruthy();
    z!.f = tr.f; z!.state = 'in'; z!.x = (tr.x + 0.5) * C; z!.y = (tr.y + 0.5) * C;
    const id = z!.id;
    sim.updateTraps();
    expect(w.zombies.find(o => o.id === id)?.hp ?? 0).toBeLessThanOrEqual(0);
    // fast-forward the remaining on-time
    w.traps[0].t = 0.01;
    sim.step([EMPTY_CMD]);
    expect(w.traps[0].on).toBe(false);
    expect(w.traps[0].cd).toBeCloseTo(TRAP_CD, 5);
    expect(sim.trapPrompt(p, 0).can).toBe(false);
  });

  it('Pack-a-Lunch teleporter: link, 1.8s delay, 30s visit, lost gun if still packing, then 90s cooldown and relink', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 11);
    const w = sim.world, lv = sim.level, p = w.players[0];
    expect(UPGRADE_SECONDS).toBe(5);
    expect(PAP_COST).toBe(5000);
    expect(TELE_COOLDOWN).toBe(90);
    w.power = true;
    p.f = lv.teleStage!.f; p.x = lv.teleStage!.x; p.y = lv.teleStage!.y;
    const start = sim.telePrompt(p, 'stage');
    expect(start?.hold).toBe(true);
    expect(start?.can).toBe(true);
    const ticks = Math.ceil(TELE_LINK_HOLD / (1 / 30)) + 2;
    for (let i = 0; i < ticks; i++) {
      const pr = sim.prompt(p);
      if (pr?.kind === 'tele' && pr.hold) sim.holdTele(p, pr);
    }
    expect(w.tele.phase).toBe('await_pad');
    p.f = lv.telePad!.f; p.x = lv.telePad!.x; p.y = lv.telePad!.y;
    w.tele.hold = 0;
    for (let i = 0; i < ticks; i++) {
      const pr = sim.prompt(p);
      if (pr?.kind === 'tele' && pr.hold) sim.holdTele(p, pr);
    }
    expect(w.tele.phase).toBe('ready');
    p.f = lv.teleStage!.f; p.x = lv.teleStage!.x; p.y = lv.teleStage!.y;
    const ride = sim.telePrompt(p, 'stage');
    expect(ride?.can).toBe(true);
    sim.useTele(p, ride!);
    expect(w.tele.phase).toBe('windup');
    for (let i = 0; i < Math.ceil(TELE_DELAY / (1 / 30)) + 2; i++) sim.step([EMPTY_CMD]);
    expect(w.inPap).toBe(true);
    expect(p.f).toBe(lv.papSpot!.f);
    expect(lv.papSpot!.f).toBe(2);
    // start an upgrade so the gun is lost on the ride back
    p.points = 20000;
    const ws = p.weapons[p.cur];
    ws.upT = 4;
    w.tele.t = 0.01;
    for (let i = 0; i < 300 && (w.inPap || w.tele.phase === 'eeroom' || w.tele.phase === 'away' || w.tele.phase === 'windup'); i++) sim.step([EMPTY_CMD]);
    expect(w.inPap).toBe(false);
    expect(p.f).toBe(lv.telePad!.f);
    expect(p.weapons.some(g => g.upT > 0)).toBe(false);
    expect(w.tele.phase).toBe('cooldown');
    expect(w.tele.t).toBeCloseTo(TELE_COOLDOWN, 5);
    w.tele.t = 0.01;
    sim.step([EMPTY_CMD]);
    expect(w.tele.phase).toBe('idle');
    p.f = lv.teleStage!.f; p.x = lv.teleStage!.x; p.y = lv.teleStage!.y;
    expect(sim.telePrompt(p, 'stage')?.hold).toBe(true);
  });
});

describe('power-up drop cycle', () => {
  it('does not repeat the last drop and holds Fire Sale until the box has moved', () => {
    const sim = Sim.create(buildLevel(kenoMap()), 21);
    const w = sim.world;
    w.boards = w.boards.map(() => 6); // no carpenter
    w.lastDrop = 'fullclip';
    w.boxMoved = false;
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const t = sim.pickDrop();
      expect(t).not.toBe('firesale');
      if (i === 0) expect(t).not.toBe('fullclip');
      if (t) seen.add(t);
    }
    w.boxMoved = true;
    let gotSale = false;
    for (let i = 0; i < 80; i++) {
      const t = sim.pickDrop();
      if (t === 'firesale') { gotSale = true; break; }
    }
    expect(gotSale).toBe(true);
  });
});
