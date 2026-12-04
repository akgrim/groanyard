# Editor entity inventory (item V)

Every entity type in the simulation, the editor tool that places it, what you can edit, and how it is checked in TEST.
Checked by `tests/editor-inventory.test.ts` (places all of them and builds the TEST level) and the browser smokes
(`tools/smoke-editor.mjs`, `tools/expand-smoke.mjs`).

| Entity | Layer / tool | Editable properties | In TEST |
|---|---|---|---|
| Wall | Walls & zones: Brush / Fill / Rect / Eraser | sub-cell brush sizes | collision, pathing |
| Window / barrier | Walls & zones: Window (paint over a wall) | which side zombies come from | zombies climb in, boards |
| Buyable door | Walls & zones: Buyable door | name, price, linked areas shown | buy to open |
| Power door | Buyable door + "Opens when power turns on" | same | opens with the power |
| Stairs | Walls & zones: Stairs (drag a box) | walk-up direction, target floor | floor change |
| Zombie spawn zone | Walls & zones: Zombie spawn paint | area | zombies spawn there |
| Player start | Spawns: Player start (or paint) | position, 45° turn | player starts there |
| Zombie spawn point | Spawns: Zombie spawn point | position | zombies spawn there |
| Wall gun | Machines: Wall gun (snaps to a wall) | weapon, price, ammo price | buy / ammo |
| Grenade / Claymore / Howie Knife wall-buys | Machines (snap to a wall) | position | buy |
| Perk machine | Machines | perk, price, needs power, 45° turn | buy perk |
| Pack-a-Lunch | Machines | price, needs power, 45° turn | upgrade |
| Mystery Box spot | Machines (one or more) | position, 45° turn | box spawns at one, moves |
| Power switch | Machines | price (0 = free), 45° turn | turns power on |
| Electric / fire trap | Machines: Electric trap, Kind | kind, price, length, direction | activate, kills zombies |
| Turret | Machines: Turret (or trap Kind = Turret) | price | activate, shoots zombies |
| Teleporter | Machines: Stage teleporter | link pads (W): Add link pads, tap cells; lines drawn | link all pads, ride to Pack-a-Lunch |
| Teleporter link pad | Machines: Teleporter link pad, or tap in link mode | which teleporter lists it | hold USE to link |
| PaP zombie pit / side room | Machines | position | teleporter trip destinations |
| Easter egg rock | Machines: Easter egg | count needed, song (Map tab) | find all, song plays |
| Film reel | Machines: Film Feel (reel) | position | collect, shorted teleporter |
| Lights | Props: Lamp (and chandelier) | position, scale, 45° turn | light the room, brighter after power |
| Props / furniture | Props palette | turn 45°, size, collision on/off | drawn the same, collision |

Not placeable (runtime only): power-ups/drops, the teddy bear, zombies themselves, gas clouds, thrown grenades.
