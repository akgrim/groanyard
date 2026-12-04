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
- The ride back from Pack-a-Lunch now follows the scripted 75% “eeroom” detour (4 seconds, ~30% power-up chance). See Teleporter (Keno) below.
- Fire Sale uses one box state, moved to the spot you buy from, rather than every location spinning independently at once.
- First dog-round window is rounds 5–8 (the design brief), not the source-read 5–7.
- Gas Gremlins (parody of the BO1 nova crawlers, which are an Ascension / Cosmodrome enemy rather than a Kino one) are fast crawlers: speed 105 to 135, just under the sprint band, 45% of normal health. They burst into a gas cloud (5.5 s, radius 52, 22 damage per second) whoever or whatever kills them: player, trap, blast. A nuke or teleport wipe does not leave clouds. Speed, health and cloud numbers are community / design values, not from the leaked scripts. They do not use a full-screen gas blur or a unique “crawler-only” round.
- Art: Gas Gremlins are skinny and gaunt, on all fours with a gallop and glowing gas sacs (own colour and animation). Explosion crawlers are legless torsos hauling themselves along (tools/build_crawlers.py).
- The teleporter is a radius around the booth/pad, not a tight booth collision volume.
- Traps are placed on the map (and in the editor) rather than being a countable “9 placeable traps” kit.
- Quick Re-Vive is in the starting room and does not need power (as in Kino solo); other Keno perks that need power are marked on the machines.


## Speed tiers (T5 `set_run_speed`)

From plutoniummod/t5-scripts `ZM/Common/maps/_zombiemode.gsc` and `_zombiemode_spawner.gsc`.

- `level.zombie_move_speed` starts at 1. After round N ends (before the increment) it is set to `N * 8`. So round 1 uses base 1, and round R≥2 uses `(R-1)*8`.
- `set_run_speed` rolls `randomintrange(base, base+35)` (Treyarch `[min, max)`). Then: roll ≤ 35 walk, ≤ 70 run, else sprint. The comment in that function says “0–40 walk”; the implemented ladder is 35/70 and is what we use.
- There are only three script tiers (walk, run, sprint). No separate jog. Numeric walk/run/sprint speeds in `difficulty.json` are presentation bands, not chance tables.
- Exact walk/run/sprint chances over the 35 rolls: r1 100% walk; r2 80/20/0; r5 ~11.4/88.6/0; r6 0/88.6/11.4; r10+ all sprint.
- `zombie_speed_up` (rounds 4–9): the last standing walker with legs is forced to sprint. Implemented.
- `zombie_new_runner_interval = 10` is defined in these files but no implementation was found. Not invented here.
- Community “damage bumps a zombie to a faster tier” is not in these scripts and is not implemented.

## Explosive gibs and crawlers (T5 `get_gib_ref` / `zombie_should_gib`)

From `animscripts/zombie_death.gsc` (`get_gib_ref`) and related spawner damage, plus community notes (Duckcall00 CoDz 2011; r/CODZombies u/LackingAGoodName 2017).

- `zombie_should_gib` is `amount / (amount + healthAfter) * 100 >= 10` — 10% of **pre-hit** health, not of max HP. The “10% of total HP” shorthand is a simplification.
- Living crawler conversion is explosives-only (`damageLocation` none + `derive_damage_refs` from the closest tag). We use a 2D stand-in (zombie faces +x locally; legs are backward).
- If the closest tag is a leg, refs are `[that_leg, no_legs]` equally, and both convert; a surviving walker becomes a crawler. A killing blast does not leave a crawler. Bullet leg refs only apply if already dead.
- A later `health * 0.1` after crawler conversion is unused dead code in the dump; we do not reduce HP.
- Brutes, dogs, Gas Gremlins, and already-crawling zombies are skipped.
- Explosion → crawler is **not** a flat per-blast roll.

## Lethal grenade: Cling-tex (replaces the frag)

The game has one lethal now: **Cling-tex**, a spoof of the BO1 Semtex. The old frag is gone (starting grenades, per-round refill, the NADE button and the wall-buy all hand out Cling-tex).

- Refill rule is the BO1 grenade one from `_zombiemode.gsc` `award_grenades_for_survivors` (start of every round, including 1): 0→2, 1→3, else→4. Cap 4. Max Ammo does not touch grenades (BO1 Max Ammo fills guns).
- Behaviour copies BO1 Semtex: it **sticks on contact** with a zombie, wall or the floor, and goes off after a fixed fuse. Community-documented Semtex fuse is roughly 1.5 to 2 s after sticking; we use 2 s. The fuse does not run in the air (30 s safety timer only), and a zombie it is stuck to carries it.
- **It cannot be cooked** like the old frag: holding aim only shows the landing marker, there is no overcook and nothing to release early. G or NADE arms it, the aim stick/mouse throws, G again cancels without spending one.
- Damage scaling is unchanged from the lethal we already had: 225 base (mid of the 160 to 250 "usual grenade damage" band in `animscripts/zombie_death.gsc` `get_gib_ref`), plus `zombie_damage()` extra of round + rand(100,200), splash radius 100 game units with 100% at the centre falling to 50% at the edge. Self-damage is intended.
- Fuse is not in the leaked GSC (it lives in the weapon GDT), so 2 s is a community / design value.
- Wall-buy is the old grenade station (500, fills to 4). Old custom maps with a "sticky" object load as the same station.
- Netcode: the old sticky cmd flag is gone and `NET_VERSION` is 2, so older clients are refused instead of desyncing.

## Claymores (EXP button)

- Claymores from `_zombiemode_claymore.gsc`: wall cost 1000, first buy gives 2, `between_round_over` refills clip to 2 if owned (we refill at `startRound`). Trigger radius 96, minDist 20, cone cos(70°), 0.4s beep, owner does not trigger. Damage is not in that GSC; we use 500 plus the grenade extra, splash 110. The touch button is labelled EXP; mechanics are unchanged.

## Teleporter (Keno / Kino der Toten)

From `zombie_theater_teleporter.gsc` (plutoniummod/t5-scripts).

- `level.teleport_cost = 0`. The often-quoted **1500** is Der Riese, not Kino. We implement 0 and keep the link sequence (power on → link core at the stage → link the lobby pad → use the stage to ride).
- `teleport_delay = 1.8` seconds. Visit `wait(30)`. Return: `randomint(100) > 24` → 75% “eeroom”, then `wait(4)` (this dump uses 4, not 2.5), then ~30% eeroom power-up (`RandomInt(100) > 65`). After the trip, `wait(90)` cooldown, then clear `teleporter_linked` and `core_linked` (must re-link). Community often says a 60s cooldown; the script is 90.
- `teleport_nuke(..., 300)` is lethal in the script. Design deviation: nearby non-dog, non-brute walkers are sent to the Pack-a-Lunch **pit** so they can be shot through the window during the visit, instead of being killed outright.
- Fly Trap is irrelevant and is not implemented.
- The Pack-a-Lunch is a separate floor reached only by the teleporter: projector room, window over a pit, grenade wall-buy, and a side room for the eeroom detour. Windows block bodies; bullets and grenades pass (bullet collision is walls and closed doors only).

## Film Feels (Keno’s film-reel equivalent)

Original collectibles, not a 1:1 script port of Kino’s film reels. Default 3, placed in LOGIC, hold USE (0.85s, same as Meteor-wright rocks), hidden separately from those rocks.

Collecting all of them: the teleporter stays free and skips the 90s cooldown / relink for the rest of the game, and every teleport restocks all guns plus grenades / equipment. HUD toast on unlock.

Tradeoff (design, not Kino): the pads visibly short (sparks, flicker, electric arcs) with a unique short-circuit sound, and from then on walkers can be pulled or later appear in the Pack-a-Lunch room (chance on arrival `0.35 + 0.03 * round`, cap 0.85, plus a periodic roll while you are in the room). It is no longer a safe room.

## Headshots (top-down, Phase A overhaul)

A geometric “head point in front of the facing zombie” almost always scored as a headshot, because walkers face the player. That paid 100 kill points and applied the 3.5× head multiplier on nearly every frontal bullet, which melted early-round HP and printed points. We replaced it with a per-weapon-class chance (sniper 0.48, pistol 0.30, AR 0.22, SMG 0.18, LMG 0.14, shotgun 0.08, wonder 0.08, launcher 0; +0.08 for semi/precision, cap 0.55). The roll uses the deterministic world RNG. This is a top-down design stand-in, not a T5 script port.

## Knife and Howie Knife

Knife: 150 damage, 0.55 s recovery, reach 34, lunge 20 extra, 50 lunge reach, slight aim-assist in a 55° cone. Phone: TAP then TAP-SWIPE on the right analog (quick first tap ≤180 ms / 16 px, second swipe ≥26 px in ≤160 ms, 300 ms window). Desktop still melees automatically at close range. Howie Knife (Bowie spoof) is a Keno alley wall-buy at (10, 36) for 3000: 1000 damage (one-hit through round 9 / 950 HP, two hits on round 10 / 1045), 0.40 s swing.

## Reload times

Normal and empty reloads, plus PaP magazine sizes, follow Scrappy’s table compiled 3 Dec 2026 from nazizombies / CoD Fandom weapon pages (M1911 1.63/1.8, M14 2.4/3.45, and the rest listed in that research drop). Speed Cola (Speedy Cola, 3000) already halves reload. Python / Stakeout / Olympia-style guns use per-shell or per-group times; several Pack-a-Lunch variants switch to a whole-mag or speedloader time (`reloadPerShell: 0` in `upStats`). Enfield, Kiparis and Stoner 63 have no row in that table and keep class-typical times. MP40 is not in the current box list.

## Economy diagnosis (our sim vs Scrappy part 2, 3 Dec 2026)

Checked against `/workspace/zombie-game/2026-12-03-bo1-research.md`. Already matching before this pass: start 500; point table 10 / 50 limb / 60 torso / 70 neck / 100 head / 130 knife; knife 150 dmg; M1911 20 dmg; HP r1 150, +100 to 950, then ×1.1 (r10 1045, r20 2710, r30 7030); player 100 HP, walker 50 dmg (two hits down, five with Jug); barrier cap uses the off-by-10 bug (40, 90, …, 490 from r10); box 950, PaP 5000, perk prices, Kino-like door route 750 / 1000 / 1250, lobby M14 and Olympia 500, wall ammo half price, Fire Sale box 10, Nuke 400, Carpenter 200, Double Points and Insta-Kill 30 s, max alive 24, spawn delay 2 s × 0.95^(r−1).

Deviations that were making money (and TTK) too easy, now fixed:

1. **Geometric headshots** (main culprit) — see above.
2. **Max Ammo** filled the current magazine as well as reserve. BO1 fills reserve and grenades only.
3. **Downed 5% tax** was missing; the downed player now loses 5% of current points, and a teammate who revives them receives that amount.
4. **Pack-a-Lunch ammo** was 2500; the sourced typical cost is 4500.
5. **Insta-Kill gun kills** now pay 110 (wiki; medium confidence — it may simply be 10+100). Knife insta-kills stay 130.

Not the culprit: HP scaling, cheap PaP (still 5000), an extra kill bonus (there was none besides the headshot 100), or the barrier cap (already the 40+50×(r−1) bug). Early-round zombie counts are slightly *under* the wiki (our earlyMult gives 6, 7, 12, 16, 21 vs 6, 8, 13, 18, 24) so that would not make money faster; left unchanged in this pass. No extra early-spawn-interval nerf was applied after matching the list above.

Double Points already doubles Nuke and Carpenter through `addPoints`. Chest 1.25× / abdomen 1.1× body multipliers are sourced for the M1911 but are not used in this top-down damage path (body shots stay 1× with a head-chance roll).

## BO1 game flow (Dec 3, 2026: Artur's spec checked against the T5 scripts)
Source: the public T5 script dump, github.com/plutoniummod/t5-scripts, `ZM/Common/maps/`: `_zombiemode.gsc`
(round_spawning, default_max_zombie_func, round_think, ai_calculate_health, award_grenades_for_survivors,
spectators_respawn), `_zombiemode_score.gsc`, `_zombiemode_blockers.gsc`, `_zombiemode_spawner.gsc`,
`_zombiemode_zone_manager.gsc`, `_laststand.gsc`, `_zombiemode_utility.gsc` (set_zombie_var). Code: `src/sim/bo1.ts`, `src/sim/zones.ts`.
- Count: 24 + int(3*mult) solo or int((n-1)*6*mult) co-op, mult = max(1, r/5), x r*0.15 from round 10; rounds 1-5 x0.25/0.3/0.5/0.7/0.9. No cap.
- Alive at once: 24 (zombie_ai_limit). Spawn delay 2.0, x0.95 after each round while > 0.08, then 0.08 (dips to 0.079 on round 64).
- Speed: set_run_speed rand in [move, move+35), <=35 walk, <=70 run, else sprint; move = 1 on round 1, else (r-1)*8
  (round_think sets round*8 at the END of the round). So round 1 is all walkers and round 10+ all sprinters.
- Health: 150, +100 to round 9, then hp += int(hp*0.1). Truncated every round (round 20 = 2701, not the 2710 in wiki tables);
  32-bit wrap at round 163 gives 1-HP zombies. Same health solo and co-op.
- Points: kill 50 + bonus (head 50, neck 20, torso 10, limb 0, melee 80), hit 10. Team points 45/35/30 are declared
  but add_to_team_score() is empty ("MM (3/10/10) Disable team points"): BO1 never pays them.
- Penalties: down 5% (round_up_to_ten), returned to the reviver; bleedout: every other player -10% (penalty_no_revive);
  penalty_died is a table value (mp/zombiemode.csv, script default 0.0); 25% used per the 2017 datamine and Artur's spec.
  Bled-out players respawn at the end of the round near a teammate; after round 6 anyone below 1500 gets 1500.
- Bleedout 45 s (SetDvar player_lastStandBleedoutTime 45); revive 3 s (halved by Quick Revive).
- Barrier cap: min(50r, 500), reward counted before the `<` check, so 40/90/.../490.
- Zones: spawners only in occupied zones and zones adjacent through open doors. Our maps have no zone volumes, so a zone is
  the walkable area between walls and doors. Waiting window zombies of a zone nobody is near are moved after 5 s, round count unchanged.
- Jugg: script sets max health 160 (not 250); damage scaling lives in the engine, so the community 250 / 5 hits is kept.
- Spawn loop order (round_spawning): wait while alive >= 24 or total == 0, spawn, total--, then wait(zombie_spawn_delay)
  and wait_network_frame() (no wait in solo; one acked snapshot online). So the first zombie of a round comes at once.
  Between rounds: zombie_between_round_time = 10 s. Gibbing threshold: 10% of the health the zombie had before the hit.
