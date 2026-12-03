# Gameplay numbers and where they come from

Groanyard is a parody zombie horde game. The **formulas and prices** below follow well-known, community-documented Black Ops 1 Zombies math so the difficulty curve feels familiar. Names, art, audio, and maps are original spoofs (Keno der Toten, Jugger-Nog, Ray Gum, Pack-a-Lunch, and so on). Nothing here copies logos, trademarks, or assets.

## Zombie health

- Rounds 1–9: `floor(100 * round + 50)` — 150, 250, …, 950.
- Round 10 onward: `floor(950 * 1.1^(round - 9))` — 1045 on 10, 2710 on 20, 7030 on 30.

Sources: Call of Duty Wiki “Zombie” health section; GameFAQs “Black Ops - Zombie Mode Data Guide” by wilmer007 (2011); r/CODZombies “An In-Depth look into Black Ops 1 Zombie Mechanics” (u/LackingAGoodName, 2017, from game source); CoDz “Zombie Charts” by Duckcall00 (values taken from PC code, 2011).

## Zombies per round (and 24 alive at once)

Only 24 zombies may be alive at once; the rest wait in reserve.

Community / wiki formula used in `difficulty.json` and `sim.ts`:

- Before round 10:
  `floor( (24 + max(0.5, players-1) * 6 * max(1, round/5)) * m )`
  where `m` is 0.25, 0.30, 0.50, 0.70, 0.90, then 1.0 from round 6.
- Round 10+:
  `floor( 24 + max(0.5, players-1) * 6 * (round/5) * round * 0.15 )`

This gives about 6 / 8 / 13 / 18 / 24 / 27 on solo rounds 1–6, and 33 / 60 / 105 on solo 10 / 20 / 30.

Source: Call of Duty Wiki “Treyarch Zombies” amount section. Older CoDz charts also list BinText observation fits that are close after round 10.

## Spawn delay

Starts at 2 seconds on round 1, multiplied by 0.95 each round, floored at 0.08 seconds (reached around round 64).

Sources: CoDz “Zombie Charts” (PC code); the 2017 source-read post (that write-up typo’d the cap as 0.8s; the 0.08s code value is the one that matches `2 * 0.95^63`).

## Speed

Walkers only in the first rounds; faster walkers creep in from round 2; sprinters from around round 5 and become common later. Exact official thresholds were not published as a single table, so chances in `difficulty.json` follow that widely described ramp.

## Dog (hellhound-style) rounds

- First dog round is picked at random between rounds 5 and 8 (Artur’s requested window; source-reads usually say 5–7).
- Then every 4–6 rounds after the last dog round.
- Dogs on the first two dog rounds: `6 × players`. Later dog rounds: `8 × players`.
- The last dog of the round drops Max Ammo.

Sources: r/CODZombies “An In-Depth look into Black Ops 1 Dog Mechanics”; community guides. First-window uses the brief’s 5–8.

## Points

- 10 for a non-lethal hit.
- Killing blow: 50 limb, 60 torso, 70 neck, 100 head, 130 melee / knife.
- 10 per window board repaired.
- Repair points are capped at 40 on round 1, +50 per round, max 490 (the documented cap, including the off-by-10 cap bug).
- Nuke / big boom: 400 points. Carpenter / board blitz: 200 points.

Sources: Call of Duty Wiki “Points (Zombies)”; r/CODZombies player-mechanics source read (2017).

In this top-down game, a shot counts as a headshot if it lands nearer the zombie’s “head” (a point slightly in front of the body) than the body centre. A close-range tap (fire pressed while a zombie is in knife range) is a knife hit for 150 damage (equal to round-1 health) and 130 points on a kill.

## Power-up drops

- 2% chance on a kill, and a team-points threshold starting at 2000 and growing ×1.14 each round.
- At most 4 drops per regular round.
- Carpenter only if at least 5 windows have missing boards.
- End of a dog round always drops Max Ammo (does not have to consume the 4-drop cap).

Sources: r/CODZombies “An In-Depth look into Black Ops 1 Powerup Mechanics”; CoDz charts.

## Prices

- Jugger-Nog (Juggernaut-Nog pun): 2500. Player health 100 → 250.
- Speedy Cola: 3000 (faster reload).
- Double Tapioca: 2000 (30% faster fire rate; Double Tap I style, not a damage doubler).
- Quick Re-Vive: 500 solo, 1500 co-op.
- Mystery box: 950.
- Pack-a-Lunch: 5000.
- Starting points: 500.

These are the well-known machine prices from Black Ops 1 maps, with parody names. Source: community price lists / wiki perk pages.

## Guns

Magazine size, reserve, fire rate, and rough damage follow published community weapon charts for the Black Ops 1 Zombies roster (close-range body damage, plus a typical Pack-a-Lunch bump in `upStats` or the default upgrade rules). Wonder weapons use spoof names and similar roles (Ray Gum blast, Thunder Gunk knockback, Wunderwaffle chain, Winter’s Growl frost splash). Exact per-gun tables vary slightly between sources; values live in `src/data/weapons.json`.

Headshot damage uses each gun’s `head` multiplier when the shot is a headshot (defaults around 2.5–3.5, common for that roster).

## Insta-kill

While Insta-Kill is up, any damaging hit downs a zombie. Duration 30 seconds. (Same idea as the classic power-up.)


## Power, Pack-a-Lunch and traps (Keno / Kino flow)

Keno der Toten follows the well-known Kino der Toten *flow*, with spoof names and original art:

- The lobby’s centre doors (the “theater curtain”) cannot be bought. They open when the power is turned on.
- The power switch is on the stage (backstage), reached by buying the side halls (alley or lounge) and working around to the stage. An M16-class wall buy sits next to the switch, as on Kino.
- After power: perk machines and electric traps that need power come on, Gas Gremlins (a Nova-crawler parody — original name and art) start mixing into regular rounds, and the Pack-a-Lunch teleporter can be linked.
- Pack-a-Lunch is in a sealed projector room. Link the stage booth, then the lobby pad, then ride the booth. You have 30 seconds in the room (a gun still in the machine is lost). The booth cools down for 60 seconds and must be linked again. Cost is 5000. The upgrade itself takes 5 seconds.
- Electric traps: 1000 points, need power, stay on about 25 seconds, then cool down about 60 seconds. They kill zombies in the doorway and down a player who walks through without Jugger-Nog (100 damage).

Sources: community Kino der Toten walkthroughs and map guides (Pack-a-Punch teleporter steps, trap prices/times, power switch on the stage, crawlers after power). Trap duration/cooldown follow the commonly cited 25s / 60s window.

## Power-up drop cycle (additions)

- The same drop is not picked twice in a row.
- Fire Sale only appears after the Mystery Box has moved at least once, and lasts 30 seconds. While it is up, any box spot costs 10 points.
- Other drop rules (2% chance, 2000 × 1.14 points threshold, 4 per round, Carpenter if 5+ windows are broken, Max Ammo at the end of a dog round) are unchanged.

## Known deviations from Black Ops 1 / Kino der Toten

- No fire-pit trap in the lower hall, and no wall-mounted turrets (1500). Only the electric doorway traps are in.
- The ride back from Pack-a-Lunch always returns to the lobby pad. Kino sometimes shows a short random “scream room” first; that is not simulated.
- Fire Sale uses one box state, moved to the spot you buy from, rather than every location spinning independently at once.
- First dog-round window is rounds 5–8 (the design brief), not the source-read 5–7.
- Gas Gremlins crawl and leave a damage cloud; they do not use a full-screen gas blur or a unique “crawler-only” round.
- The teleporter is a radius around the booth/pad, not a tight booth collision volume.
- Traps are placed on the map (and in the editor) rather than being a countable “9 placeable traps” kit.
- Quick Re-Vive is in the starting room and does not need power (as in Kino solo); other Keno perks that need power are marked on the machines.
