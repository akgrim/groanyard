# Call of Booty: Z0MB135! — web edition

*Call of Booty: Z0MB135!* (repo and URL: groanyard). A top-down, round-based zombie survival game for phone and computer browsers. It's the unrestricted big brother of the PocketOS Groanyard app. Solo, or online co-op for 2–4 players (free, peer-to-peer; see `NETCODE.md`). The HD art is generated and built by `tools/build_art.py` (see `ART_SPEC.md`); Artur can swap in his own.

## Run it on this machine

```bash
cd /workspace/groanyard-web
npm install            # once
npm run dev            # play at http://localhost:5173 (add ?debug for the debug overlay)
npm test               # simulation unit tests (determinism, pathing, rules, map import)
npm run build          # production build into dist/
npm run smoke          # headless Chrome test on desktop + phone sizes, screenshots in qa/
npm run smoke:online   # two players over a same-browser link: lobby, quick match, play, host leaving
npm run smoke:voice    # walkie: 3 Chrome pages with a fake mic, hold-to-talk, relay, icons, mute, denied message
npm run smoke:fx       # drives real door / box / perk / PaP actions and screenshots the particle cues
npm run smoke:editor   # headless Chrome test of the map editor (uploads, paint, place, pinch, export, autosave, play-test)
npm run preview        # serve the built game at http://localhost:4173 (works offline after one visit)
```

## How the code is laid out

- `src/sim/` is the game itself, in plain TypeScript with **no Phaser**: map format, level, rules, zombie AI, horde director, and seeded random numbers. It advances in fixed 1/30 s ticks from small per-player commands (`Cmd`). Same map + seed + commands gives the same state hash. Online, the host's browser runs it and the others mirror it.
- `src/data/difficulty.json` holds every balance number: round sizes, health curve, speed mix, special rounds, director budget/phases, drops, and boards.
- `src/editor/` is the map editor: `model.ts` holds every edit with no DOM (unit tested), `ui.ts` draws it, and `store.ts` autosaves to IndexedDB.
- `src/net/` is online co-op: snapshot deltas (`snapshot.ts`), host/client sessions (`session.ts`) and the PeerJS link (`peer.ts`).
- `src/game/` is the Phaser client: drawing, lighting, input (touch, keyboard/mouse, gamepad), HUD, sound, and menus.
- `src/sim/collide.ts` is polygon collision for walking and bullets (and auto-shoot line of sight). The polygons are merged from the cell grid; you still author maps on the grid.
- `public/assets/manifest.json` lists the art slots. A missing file means the placeholder is used.
- `public/sw.js` and `public/manifest.webmanifest` handle install-to-home-screen and offline play.

## Maps

The game reads `groanyard-map` v1 `.json` files. That includes the painted floor (textures), the logic grid (walls, windows, doors, stairs — including 1/8-cell sub-blocks), guns, perk machines, the power switch, Pack-a-Lunch, Mystery Box spots, and player and zombie spawns. Use **Load a map file** on the title screen. The default map is **Keno der Toten**, a large spoof of Kino der Toten with rooms styled after the real ones: you spawn in the ornate Lobby, then buy through the Alley or the Bar & lounge to the Dressing room and Backstage (power switch beside the M16). Power opens the theater doors into the Grand foyer and the Theater (stage and rows of seats). There is also an Upper hall and a Projection room, a Pack-a-Lunch teleporter (30s visit), electric doorway traps, Gas Gremlins after power, and a training loop.

## Map editor

Open it with **Map editor** on the title screen (or go to `…/?editor`). It works on phones (portrait or landscape) and computers.

The editor has two layers. The big **PAINT / LOGIC** button (or Tab on a computer) swaps between them and remembers the last tool you used on each. The other layer stays visible but dimmer.

**PAINT layer** is for how the floor looks.

1. Open the **Textures** tab. The built-in Starter Pack is a set of floor, wall and detail tiles on texture sheets. Tap a tile to pick it, or **Upload a texture PNG**. After upload (or with **Crop / slice this sheet**), use **Grid slice** with a tile size to cut the sheet into tiles, or **Draw a box** and drag on the picture to add one tile by hand.
2. Use **Brush**, **Fill**, **Rect**, **Eraser** or **Eyedrop**. Brush size is a full cell, half, quarter or eighth of a cell. Textures tile on that grid.
3. Uploaded pictures are stored on this device and are saved inside the map file when you export.

**LOGIC layer** is for collision and items (no collision-picture is required).

1. **Paint** walls, windows, doors, stairs, walkable floor, and spawn zones. The same brush sizes work here, so a wall can be only half a cell thick. Touching painted window/door cells still group into one buyable door or window.
2. **Place** wall guns (weapon, price, ammo price), perk machines (perk, price, needs power), the power switch, Mystery Box spots, Pack-a-Lunch, electric traps, teleporter pad and stage booth, zombie spawn points, and the player start. Drag a box for **Stairs**: set which way is up and which floor they lead to. A second floor is added if needed.
3. **Select** to tap things, drag them, nudge with the arrow keys, rotate, or delete. A window's "Zombies come from" arrow sets where they climb in. Doors show which areas they join.
4. Loading a colour **collision picture** is still available under the map / advanced settings for old maps.

**Guns** tab: **Add a new custom gun**, or pick a built-in one and change its stats (damage, fire rate, magazine, reserve, reload, spread, bullet speed, pellets, penetration, fire mode, move-speed, wall-buy price, box weight, upgraded name). **Upload gun PNG** adds a picture that shows on wall buys and in your hands. The roster and pictures are saved with the map.

**Box** tab: set the Mystery Box cost, how soon a teddy bear can appear, the teddy chance, and a weight slider per gun. When the teddy bear rolls, the box refunds the points, flies to another box spot you placed, and a marker shows where it went.

**TEST** (big green button) starts the current map immediately, at the player start (or the centre of the view if there isn't one). **BACK** (top right in play) or **Back to editor** in the pause / game-over menu returns to the editor with your work and camera kept.

**Props** tab: place furniture, cover, outdoor pieces and flat decor (carpets, cracks, grime). Solid items block walking and bullets; low cover blocks walking only; carpets and overlays do not. Snap to the 1/8 grid, or place freely. Collision can be turned off per item.

**Meteor-wright** easter egg: place rocks with the Easter egg tool. Hold USE on each. After enough are found, a placeholder tune plays — or upload your own mp3/ogg/wav/m4a in Map settings. Stop the song from the pause menu.

**Gore** (title / pause) turns blood spray and floor stains on or off. The player is a top-down character with a walk cycle and holds the current gun (your uploaded PNG, or a class silhouette).


Pinch or mouse wheel to zoom. Drag empty space (or use **Pan**, right-drag or Space+drag) to scroll. Undo/Redo (Ctrl+Z / Ctrl+Y) go back 80 steps. Everything autosaves on the device. **Save map (.json)** downloads a Groanyard map file.

Gameplay numbers (zombie health, round size, points, prices) live in `src/data/*.json`. Sources are listed in `src/data/SOURCES.md`. Names are spoofs (Jugger-Nog, Speedy Cola, Double Tapioca, Quick Re-Vive, Pack-a-Lunch, Ray Gum, Thunder Gunk, Wunderwaffle, Keno der Toten).

## Menu, accounts and high scores

The title is a playable level: a small interrogation room in the game's own engine and art, with no zombies; the menu runs on the big TV across the top. Mace-on starts strapped in the chair. Wiggle both sticks side to side (or A/D and ←/→) to break free, walk around with the normal controls, and walk back to the chair and press USE (E) to sit down.

- **Walkie (online)**: hold the WALKIE button (or V) to talk to your team; Opus mono ~20 kbps, a static click on start/end, 🔊 by the speaker's name; "Voice chat" in settings mutes others. The mic is only asked for on your first press.
- **Online co-op**: Quick match, Host a room (5-character code), or Join by code. 2–4 players, free, peer-to-peer. Details and limits: `NETCODE.md`.
- **Sign in**: a name plus a 4–6 digit PIN, or *Random name*, or play as a guest. The PIN is only stored as a salted PBKDF2-SHA-256 hash.
- **High scores**: best round, points or kills per map. Scores are kept on each device today; `LEADERBOARD_SETUP.md` explains how to switch on a free shared online board in about 15 minutes.

## Deploy (GitHub Pages, free)

The build uses relative paths (`base: './'` in `vite.config.ts`, a relative manifest `start_url`/`scope`, and the service worker registered as `./sw.js` with scope `./`), so it works at `https://<user>.github.io/<repo>/` or any subfolder with no changes.

`.github/workflows/pages.yml` type-checks, runs the unit tests, builds, and publishes `dist/` to Pages on every push to `main` (or by hand from the Actions tab). One-time setup:

1. Create a GitHub repo (public repos get Pages free) and push this folder to its `main` branch. `node_modules`, `dist` and `qa` are git-ignored.
2. In the repo, go to **Settings → Pages → Build and deployment → Source** and pick **GitHub Actions**.
3. Push (or run the workflow). The site URL shows on the workflow run and in Settings → Pages.

When you ship a new version, bump `VERSION` in `public/sw.js` so installed copies pick up the new files. The headless smoke tests need Chrome, so they run locally and not in the workflow.

## Phone controls

Twin-stick: left thumb walks, right thumb aims. Faint rings at the lower corners mark the resting stick positions — touch near one and the stick snaps to it; touch elsewhere in that half of the screen and the stick appears under your thumb.

The main buttons form a triangle at the bottom centre: **USE** on top, **R** (reload) and **NADE** below it. The extras sit in a small arc beside them: **SWAP**, **RUN** (sprint toggle), **AUTO**, **CLING** and **CLAY**. There is no knife button: tap the right side, then quickly swipe, to knife in that direction.

**Auto-shoot** is on by default. The game fires at the nearest zombie you can see inside a faint ring around you. The ring is full size when you stand still and shrinks while you walk (it eases between the two). Pointing the aim stick picks a target, still inside the ring and in sight. Turn it off from the title screen, the pause menu, or the AUTO button (phones) if you want to fire only by pushing the right stick past the middle (or clicking / holding Space on a computer).

## Admin profile and sound settings

A built-in profile **Admin** exists on every device (PIN given to Artur; only its salted hash is in the code). It is a
client-side convenience, not real security. Signed in as Admin, Settings shows **Sound settings** (see SOUNDS.md).

## Wall buys, traps and turrets (Keno der Toten)

Wall-buy prices follow BO1 Kino der Toten: Olympia 500, M14 500, MP5K / PM63 / MPL 1000, AK-74u / M16 1200, Stakeout 1500;
ammo half price, Pack-a-Lunch ammo 4500. Every wall buy hangs on a wall facing into the room. Traps need power:
electric doorways (1000, 30 s cooldown), the alley fire trap (1000, 45 s cooldown), two auto-turrets (1500).

## Windows launcher artwork

The Windows icon is `branding/app.ico`. Keep the same artwork in launcher and installer builds.
In the Projects workspace, run `debug\build-launcher.cmd` to rebuild `Groanyard.exe` and `debug\health-check.cmd` to check icon resources and the project. The builder tests the launch target before replacing the EXE.
