# Groanyard overhaul roadmap

Source of truth for the t125u overhaul. Check items off as they land. If something fails 3 times, mark it **BLOCKED** with the reason and move on. Max 2 art regenerations per asset. Unit tests per change; full smoke once per phase. Stop a phase if it exceeds ~2.5 hours and report. Commit, push, and verify CI/live after each phase. Artur asked to run Phases A→B→C→D continuously (no stop-and-report after A). Use best judgment on ambiguity and record decisions here. Push and deploy after each phase.

Artur is not a developer: every user-facing change should be obvious in play, and any setup steps must be written in plain language.

---

## Phase A — controls, HUD, feel

- [x] Analog sticks spawn exactly where the finger touches (floating sticks). Left half = move, right half = aim. Remove fixed-ring snapping.
- [x] Action buttons (USE, SWAP, R, NADE, CLING/C, AUTO) sit bottom-center in a triangle / cluster. Ergonomic rounded shapes, bigger hit targets, styled with the new HUD.
- [x] Sprint button is a toggle.
- [x] Gameplay focus point (camera target) sits slightly UP so the player is above screen center, away from the thumbs (portrait and landscape).
- [x] Zoom: default more zoomed in than before. Settings option Zoomed in / Normal / Zoomed out, saved.
- [x] Outlines: player blue, enemies red (shader or sprite outline), readable on dark maps.
- [x] Headshots: chance on hit (top-down cannot aim at heads). Base chance per weapon class, tuned to BO1 feel, higher for precision weapons. Used for the BO1 headshot multiplier and points. Cited in SOURCES.md.
- [x] Knifing (phone): TAP, then TAP-SWIPE on the right analog area. First a quick tap; within ~300ms a second touch that swipes (~20–30px). The knife lunges in the swipe direction of the second touch, with a short lunge and slight aim-assist toward a zombie near that direction. Do not add a separate knife button. Must not conflict with normal aim drags (those do not start with a quick preceding tap) or grenade aim. Desktop keeps close-range melee on fire when in range. BO1 values (~150 dmg, lunge range, ~0.5–0.6s recovery), cited in SOURCES.md.
- [x] Howie Knife (Bowie spoof) wall-buy on Keno der Toten, 3000 points, higher melee damage (one-hit to about round 9–10), faster swing, clear wall-buy icon, sensible map spot.
- [x] Economy / pacing: diagnose in OUR sim (not external “typical points” guides as the primary evidence). Compare rounds 1–10 zombie counts, max-active (BO1 cap 24), spawn delay (~2s shrinking per round), HP, early walker speed, points (10 hit / 60 body / 100 head / 130 knife), and bonus/double-counting (geometric “head” hits, pellets, pierce). Run a headless average-player sim for points and round duration vs BO1. Fix BO1 deviations first. Only if still too fast, a light early-spawn-interval tweak, noted in SOURCES.md. 3-attempt guard: if inconclusive, leave economy alone and report findings. Include before/after numbers in the Phase A report.
- [x] Reload times per weapon match BO1 (normal and empty where known; also PaP). Sourced table, cited in SOURCES.md.
- [x] CoD-style round counter: chalk tally marks for rounds 1–10, then numerals from 11, red chalk look, round transition animation.
- [x] New HUD: equipped weapon (icon + name), ammo mag/reserve, health (red-screen vignette + slim indicator), points, active perk icons, grenades/equipment counts. Clean, legible, BO1-spoof style. Not clunky.
- [x] Blood stains are real splatter shapes (irregular drips/sprays, several variants, directional), linger much longer (cap count, oldest fade).
- [x] Electric traps exist on Keno and are clearly visible and readable.
- [x] Interactables (wall guns, doors, perks, box, PaP, traps, power, teleporter pads) are more readable: bigger sprites, chalk outlines for wall guns, prompt with name and cost when near, subtle glow.
- [x] Rooms are not all square: filler geometry (angled walls, pillars, alcoves, rounded corners, debris piles, counters) shapes Keno rooms. Nav stays reachable (nav test).
- [x] Unit tests for new rules (headshot chance, reload table, economy/pacing if sim-facing, nav after filler).
- [x] Smoke once for Phase A. Screenshots of HUD, sticks/buttons, outlines, blood, traps, interactables, shaped rooms, round counter.
- [x] Commit, push, CI + live verify.

**Phase A status:** DONE — shipped 202793d, CI green, live bundle index-uA0NOSE4.js / sw v8 (started 3:10 AM America/New_York, 3 Dec 2026).

**Decisions recorded:** Knife is TAP then TAP-SWIPE (no knife button). Chalk tallies are rounds 1–10, numerals from 11. Sprint is a 1.18× burst on a 190 walk, not a walk nerf. Economy: geometric heads were the main “too fast” bug; Max Ammo no longer fills the mag; 5% downed tax added; PaP ammo 4500; Insta-Kill gun kills 110 (wiki, medium confidence). HP, doors, PaP 5000, point table, and barrier cap already matched Scrappy part 2. Early-round counts stay slightly under the wiki (6/7/12/16/21 vs 6/8/13/18/24). No extra spawn-delay nerf.

---

## Phase B — art (generative AI)

Use GenerateImage (`cursor.studio`) for high-quality art. If it is unavailable, stop that part and list the assets needed. Quality-check each generation by viewing the image (readability, transparency, top-down angle, style match). At most 2 regenerations each, then pick the best. All art is a spoof of Black Ops 1: parody names, no real logos, no copied art.

- [x] Player sprite: GTA2-style top-down (straight down on head and shoulders). Animate ONLY the legs while walking; upper body static, rotated to aim; holding the current weapon. Clean sheet, transparent background, consistent scale.
- [x] Zombies in the same style, green-skinned, a few variants, legs-only walk. Crawler, gremlin, brute, and dog variants to match.
- [x] Bigger, clearer, more detailed art for Pack-a-Lunch, perk machines, mystery box, power switch, traps, teleporter pads, wall-buy chalk, doors/debris, and props. Increase in-world size and/or zoom so they read on a phone.
- [x] Better floor and wall textures (higher detail, tileable).
- [x] MENUS: AAA-looking main menu as a spoof of the BO1 interrogation room. A big TV on the top of the screen IS the menu (Play, Map Editor, Settings, Online, High Scores). Below it, the room with the strapped-in protagonist (parody name, e.g. “Mase-on” / “Alex Mace-on”; no real likeness).
- [x] Hidden easter egg: wiggling both regular controls (both sticks or keys) frees his arms; when both are freed he escapes the chair and can walk around the room on the bottom of the screen; walking back to the chair sits him down again.
- [x] Restyle all other menus / pause / settings to match.
- [x] Smoke once for Phase B. Screenshots of new sprites, machines, menu room (strapped and escaped).
- [x] Commit, push, CI + live verify.

**Phase B status:** not started

---


**Phase B status:** DONE (3:46 AM America/New_York). GenerateImage was available; every output was QC’d. Regenerations used: player 1 (removed the baked-in rifle so the real weapon shows), hound/gremlin 1 (first was a side view), room 1 (needed an empty, chair-less wide room) — all within the 2-per-asset cap. Wall-buy chalk is drawn in-engine (pulsing chalk boxes) instead of a bitmap. ART_TODO.md not needed.

## Phase C — online co-op

$0 hosting now; any paid cost must be approved first ($10/mo cap later). Prefer WebRTC peer-to-peer with host authority (host runs the deterministic sim) and a free signaling option (e.g. PeerJS public broker), with STUN/TURN fallback notes.

- [x] Quick Match joins an open public room, or hosts one if none is available.
- [x] Every room has a short room code, shown in the lobby and in the pause menu. Join by Code option. Up to 4 players.
- [x] Netcode: input-delta or snapshot-delta compression, quantized positions, ~20–30 Hz tick, client prediction for the local player, interpolation for others, delta-encoded entity state, reliable channel for events (buys, doors, power-ups), unreliable for movement.
- [x] Measure and report bandwidth per player.
- [x] Headless 2–4 player tests (multiple browser contexts). Fix desyncs.
- [~] Smooth-play extras as needed: reconnect, host migration or graceful end, revive in co-op, BO1 shared-points rules, downed state, spectate.
- [x] Keep the sim deterministic; tests stay green.
- [x] Smoke once for Phase C.
- [x] Commit, push, CI + live verify.

**Phase C status:** DONE (3 Dec 2026, about 4:20 AM America/New_York). See `NETCODE.md`.
- Shipped: PeerJS free broker + free STUN, host-authoritative sim, quick match (QUICK1–6, hosts if none open), 5-char room code in lobby / pause / HUD, join by code, delta snapshots with per-slot array patches, spawn-only bullets, prediction + reconciliation, 100 ms interpolation, clear "couldn't connect" / "no room" / "room full" / "already started" / "host left" messages, name tags, team HUD, spectate when out, revive in co-op.
- Bandwidth: ~1.5 KB/s per client early; ~7.5 KB/s heavy (4 players firing, 12 zombies).
- Tests: tests/net.test.ts (11, 2–4 players over a lossy loopback); `npm run smoke:online` two-window check, all pass.
- Skipped / logged: reconnect and host migration (graceful end instead). BO1 shared-points rule (teammates earning points for others' kills) not applied: the research was medium confidence and BO1 normally pays the killer only. No TURN relay (costs money). Real WebRTC data could not run on the build box (UDP blocked); broker signalling verified live, data path verified by loopback tests.

---

## Phase D — accounts, leaderboard, final pass

**Decisions (3:18 AM America/New_York, 3 Dec 2026):**
- Skip Google sign-in and Firebase Auth entirely (Artur’s final instruction tonight).
- Accounts are **username + 4–6 digit PIN**. The PIN is hashed client-side with a per-user salt (Web Crypto / SHA-256) before it is stored or sent. Plain PINs are never written to disk or transmitted.
- Usernames must be unique (in the active store) and pass a family-friendly word filter. A “random name” button suggests fun BO1-parody names (e.g. Mace-on, Film Feel Fan, Pack-a-Luncher).
- Guest play is always allowed: a random guest name, scores stay on this device only.
- Online leaderboard (high round, kills, points, per-map) must be $0 and must not require Artur to create an account for us to ship. **No write-capable public backend can be provisioned without someone opening an account**, so the game ships a pluggable adapter: local IndexedDB is the default (works offline, per-device), plus a documented remote hook. `LEADERBOARD_SETUP.md` will give Artur plain, free-tier steps if he later wants a shared online board. No paid tiers, no spending.
- Submitted scores get basic anti-cheat sanity checks (round vs time, points vs kills, obvious impossible values rejected).

- [x] Username + PIN sign-in, salted hash, uniqueness, family-friendly filter, random-name button, guest play.
- [x] Pluggable leaderboard adapter (local default + optional remote). Anti-cheat checks. LEADERBOARD_SETUP.md.
- [x] Final playthrough, fix errors, polish, performance check on a simulated mid-range phone.
- [x] Update README / ART_SPEC / SOUNDS.md.
- [x] Final report.

**Phase D status:** DONE (3 Dec 2026, about 4:45 AM America/New_York).
- Accounts: name + 4–6 digit PIN, PBKDF2-SHA-256 with a 16-byte random salt per user (60k rounds), PIN never stored; unique names ignoring case; family-friendly filter (leetspeak, spacing, whole-word list, allow-list for names like Cassidy/Hancock); BO1-parody random names; guests get a random "Guest …" name and device-only scores; 5 wrong PINs lock the name 30 s+.
- Leaderboard: per map, best round / points / kills, one line per player; anti-cheat checks (whole numbers, ranges, minimum time per round, kills vs spawnable zombies, points vs kills). Local IndexedDB board by default; optional shared board via `public/leaderboard-config.json` + `leaderboard/worker.js` (Cloudflare free tier, unit tested with a fake KV, not deployed: needs Artur's free account). Steps in LEADERBOARD_SETUP.md.
- Final pass: floor-change banners are now per player in co-op; README phone-controls text updated to the triangle layout. Phone perf (390×844 @2x, CPU 4× slower, software GPU, round 8): about 47 fps (lighting high) / 51 fps (low).
- Tests: tests/account.test.ts (11), tests/worker.test.ts (1); browser check tools/account-smoke.mjs (11 checks) all pass.

## Fix pass E — Artur's phone play (3 Dec 2026, morning, America/New_York)

- [x] Touch sticks rewritten on Pointer Events (`src/game/touch.ts`, `src/game/input.ts`): per-pointer tracking, pointer capture, `touch-action:none`, resets on cancel / lost capture / blur / hidden / pagehide; any spot on each half that isn't a button spawns that side's stick; a new finger takes over a stuck stick; buttons capture their own pointers. Root causes fixed: the button cluster's bounding box (+12 px) was a dead zone across most of the bottom; tap-then-hold never became an aim stick; a missed "up" left a stick stuck forever; every game leaked a new set of listeners.
- [x] Death screen: "Play again" crashed in `create` (stale lighting image from the last run) and left a HUD-less grey floor. Scene refs reset on create. New BO1-style GAME OVER (red/black fade, rounds survived, stats, save line, Retry / Main Menu; no taps until it has faded in).
- [x] Title room is a real level (`src/sim/menuRoom.ts`): interrogation room, strapped in the chair, wiggle both controls to break free, walk with normal collision, USE at the chair to sit. TV across the top is the menu. Painted Mason / room pictures removed.
- [x] Keno restyled after Kino der Toten: Lobby (spawn, deco carpet, ticket booth, link pad), Grand foyer, Theater (stage + seat rows), Dressing room (MP5K), Alley (cobbles, fire-trap passage), Bar & lounge (Speedy), Backstage (power switch by the M16, teleporter core), Upper hall, Projection room (Pack-a-Lunch). Film Feel moved out of the lobby. New painted textures + 24 prop sprites (`tools/build_art_rooms.py`).
- [x] Walls exactly one cell thick everywhere (fixed the double walls between the theater and the rooms below, the 3-thick projector wall, two upper windows buried in solid wall), drawn with a brick cap, lit top/left rim, dark lip and floor shadow; door sills. `tests/walls.test.ts` checks it.
- [x] Off-screen zombie arrows (max 4, nearest, fade/shrink with distance); reload ring with seconds countdown (local player only).
- [x] Error net (`src/game/errors.ts`): frame errors logged (localStorage `gy_errors`), a burst shows "Something broke" with Back to menu / Reload.
- [x] Tests: `tests/touch.test.ts`, `tests/walls.test.ts`, `tests/bot.test.ts` (input bot buys every door, power, perks, box, then plays rounds 1–5; and rounds 1–4 with doors shut), `tools/touch-e2e.mjs` (CDP multi-touch, 60 cycles), `tools/qa-shots.mjs` (menu room, rooms, arrows + reload ring, game over).

## Walkie + animation cues (3 Dec 2026)

- [x] Push-to-talk voice (`src/net/voice.ts`, `src/game/voiceUI.ts`): WebRTC audio over PeerJS media calls (each call is its own RTCPeerConnection, so the game's data channels and the 30 Hz tick are untouched). Star topology: clients call the host, the host relays each client to the others and sends its own mic to everyone (2–4 players). Opus mono, SDP capped at 20 kbps (`maxaveragebitrate`, `b=AS:24`, FEC + DTX on, sender `maxBitrate`), echo cancellation / noise suppression / auto gain on. Hold the WALKIE button in the arc (or hold V). The mic permission is asked on the first press only; the mic is gated through a WebAudio gain so nothing is sent between presses. Static click on talk start and end (heard by the talker and the listeners). 🔊 on the speaker's name tag and in the team list; "Voice chat" toggle in settings mutes others; a readable message if the mic is blocked or the page isn't https.
- [x] Animation cues (cosmetic only, never read by the sim): door opening throws dust clouds + wood/rubble chips; wall-buy chalk puff + sparkles; perk bottle ring + coloured sparks; mystery box sparkles while spinning/waiting, flash + ring when ready, teddy smoke puff, moved-box puff; Pack-a-Lunch swirl while packing, big purple burst when done. Sim events gained positions (`wallbuy`, `perk`, `bench`).
- Tests: `tests/voice.test.ts` (8), `tests/fx-events.test.ts` (2), `tools/voice-smoke.mjs` (3 real Chrome pages, fake mic), `tools/fx-shots.mjs`.
- Limits: the box this was built on blocks WebRTC UDP, so live PeerJS media (real network, STUN) has only been exercised through the signalling-free test bus plus a local SDP negotiation, not end to end across the internet.

---

## Batch F — Kino pass (3 Dec 2026, afternoon, America/New_York)
- [x] F-A: title room computer (reel gone), lockers unlock the Wunderwaffle for the next game (box only), USE hidden unless something is usable, stronger strain shake, no wiggle hint text; menu room hugs the TV on phones.
- [x] F-A: Kino der Toten box pool + BO1 weights (wonder share 15% r5-9 / 20% r10+), teddy rules (never before pull 4, guaranteed on the first move by pull 8, 30%/50% after), excludes start/wall guns, held guns and the locked Waffe (tests/box-kino.test.ts).
- [x] F-A: zombies never path through locked doors, never stay in locked rooms; stranded or long-stuck zombies respawn at a valid window (tests/zombie-reach.test.ts).
- [x] F-A: windows keep a sill/frame at zero boards; zoom in 7 cells / normal 11 / out 15; brighter rooms + lamp lights; new marble (no more "missing texture" checker).
- [x] F-A: wall buys snap to the nearest wall and hang on it as a plaque facing into the room (tests/wallbuy-wall.test.ts).
- [x] F-B: top HUD bar (portrait spoof, health, round, points, tappable weapon image = swap, ammo, perks), phone portrait + landscape (tools/hud-shots.mjs).
- [x] F-B: Kino wall prices (ammo half, PaP ammo 4500), MPL + Stakeout wall buys, Olympia damage x2 (base + PaP).
- [x] F-B: visible staircase art (treads, rails, shading, UP/DOWN label) on every stair zone.
- [x] F-B: power-up tokens (original art), quiet shimmer loop while one is out, off-screen power-up arrows with mini icons.
- [x] F-B: Artur's barrier-tear recordings (trimmed mono AAC), positional + smoothstep falloff, 3-voice cap.
- [x] F-B: Admin profile (hash only), admin Sound settings (4 sections, uploads in IndexedDB, class / group defaults, Set to all).
- [x] F-B: empty mag = hammer click, then reload.
- [x] F-C: true-scale 4-facing furniture, presets, denser rooms, interior walls + train loop (upper hall), traps (30 s electric, 45 s fire) and 2 turrets.

## Loop / credit guards

- Max 3 attempts per failing item, then **BLOCKED** with reason, then move on.
- Max 2 regenerations per art asset, then pick the best.
- Do not rerun full smoke more than once per phase.
- Run unit tests per change.
- If a phase exceeds ~2.5 hours, stop and report.
- Artur is asleep: do not stop for inputs; finish A→D. $0 hosting only (PeerJS public broker, free STUN, no paid TURN). Parody names; no real CoD logos/art/audio.
