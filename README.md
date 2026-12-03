# Groanyard — web edition (Milestone 1)

A top-down, round-based zombie survival game for phone and computer browsers. It's the unrestricted big brother of the PocketOS Groanyard app. Single player for now, built so online co-op can be added later. The art is placeholder art; Artur draws the real art (see `ART_SPEC.md`).

## Run it on this machine

```bash
cd /workspace/groanyard-web
npm install            # once
npm run dev            # play at http://localhost:5173 (add ?debug for the debug overlay)
npm test               # simulation unit tests (determinism, pathing, rules, map import)
npm run build          # production build into dist/
npm run smoke          # headless Chrome test on desktop + phone sizes, screenshots in qa/
npm run smoke:editor   # headless Chrome test of the map editor (uploads, paint, place, pinch, export, autosave, play-test)
npm run preview        # serve the built game at http://localhost:4173 (works offline after one visit)
```

## How the code is laid out

- `src/sim/` is the game itself, in plain TypeScript with **no Phaser**: map format, level, rules, zombie AI, horde director, and seeded random numbers. It advances in fixed 1/30 s ticks from small per-player commands (`Cmd`). Same map + seed + commands gives the same state hash. That's what a future Colyseus server would run.
- `src/data/difficulty.json` holds every balance number: round sizes, health curve, speed mix, special rounds, director budget/phases, drops, and boards.
- `src/editor/` is the map editor: `model.ts` holds every edit with no DOM (unit tested), `ui.ts` draws it, and `store.ts` autosaves to IndexedDB.
- `src/game/` is the Phaser client: drawing, lighting, input (touch, keyboard/mouse, gamepad), HUD, sound, and menus.
- `src/sim/collide.ts` is polygon collision for walking and bullets (and auto-shoot line of sight). The polygons are merged from the cell grid; you still author maps on the grid.
- `public/assets/manifest.json` lists the art slots. A missing file means the placeholder is used.
- `public/sw.js` and `public/manifest.webmanifest` handle install-to-home-screen and offline play.

## Maps

The game reads `groanyard-map` v1 `.json` files. That includes the painted floor (textures), the logic grid (walls, windows, doors, stairs — including 1/8-cell sub-blocks), guns, perk machines, the power switch, Pack-a-Lunch, Mystery Box spots, and player and zombie spawns. Use **Load a map file** on the title screen. The default map is **Keno der Toten**, a large two-floor spoof with every machine and a training loop.

## Map editor

Open it with **Map editor** on the title screen (or go to `…/?editor`). It works on phones (portrait or landscape) and computers.

The editor has two layers. The big **PAINT / LOGIC** button (or Tab on a computer) swaps between them and remembers the last tool you used on each. The other layer stays visible but dimmer.

**PAINT layer** is for how the floor looks.

1. Open the **Textures** tab. The built-in Starter Pack is a set of floor, wall and detail tiles on texture sheets. Tap a tile to pick it (or upload your own PNG and use a piece of it).
2. Use **Brush**, **Fill**, **Rect**, **Eraser** or **Eyedrop**. Brush size is a full cell, half, quarter or eighth of a cell. Textures tile on that grid.
3. Uploaded pictures are stored on this device and are saved inside the map file when you export.

**LOGIC layer** is for collision and items (no collision-picture is required).

1. **Paint** walls, windows, doors, stairs, walkable floor, and spawn zones. The same brush sizes work here, so a wall can be only half a cell thick. Touching painted window/door cells still group into one buyable door or window.
2. **Place** wall guns (weapon, price, ammo price), perk machines (perk, price, needs power), the power switch, Mystery Box spots, Pack-a-Lunch, zombie spawn points, and the player start. Drag a box for **Stairs**: set which way is up and which floor they lead to. A second floor is added if needed.
3. **Select** to tap things, drag them, nudge with the arrow keys, rotate, or delete. A window's "Zombies come from" arrow sets where they climb in. Doors show which areas they join.
4. Loading a colour **collision picture** is still available under the map / advanced settings for old maps.

**Guns** tab: pick a gun, change its stats (damage, fire rate, magazine, reserve, reload, spread, bullet speed, pellets, penetration, fire mode, move-speed, wall-buy price, box weight, upgraded name), or add a new one. A custom roster is saved with the map.

**Box** tab: set the Mystery Box cost, how soon a teddy bear can appear, the teddy chance, and a weight slider per gun. When the teddy bear rolls, the box refunds the points, flies to another box spot you placed, and a marker shows where it went.

**TEST** (big green button) starts the current map immediately, at the player start (or the centre of the view if there isn't one). **BACK** (top right in play) or **Back to editor** in the pause / game-over menu returns to the editor with your work and camera kept.

Pinch or mouse wheel to zoom. Drag empty space (or use **Pan**, right-drag or Space+drag) to scroll. Undo/Redo (Ctrl+Z / Ctrl+Y) go back 80 steps. Everything autosaves on the device. **Save map (.json)** downloads a Groanyard map file.

Gameplay numbers (zombie health, round size, points, prices) live in `src/data/*.json`. Sources are listed in `src/data/SOURCES.md`. Names are spoofs (Jugger-Nog, Speedy Cola, Double Tapioca, Quick Re-Vive, Pack-a-Lunch, Ray Gum, Thunder Gunk, Wunderwaffle, Keno der Toten).

## Deploy (GitHub Pages, free)

The build uses relative paths (`base: './'` in `vite.config.ts`, a relative manifest `start_url`/`scope`, and the service worker registered as `./sw.js` with scope `./`), so it works at `https://<user>.github.io/<repo>/` or any subfolder with no changes.

`.github/workflows/pages.yml` type-checks, runs the unit tests, builds, and publishes `dist/` to Pages on every push to `main` (or by hand from the Actions tab). One-time setup:

1. Create a GitHub repo (public repos get Pages free) and push this folder to its `main` branch. `node_modules`, `dist` and `qa` are git-ignored.
2. In the repo, go to **Settings → Pages → Build and deployment → Source** and pick **GitHub Actions**.
3. Push (or run the workflow). The site URL shows on the workflow run and in Settings → Pages.

When you ship a new version, bump `VERSION` in `public/sw.js` so installed copies pick up the new files. The headless smoke tests need Chrome, so they run locally and not in the workflow.

## Phone controls

Twin-stick: left thumb walks, right thumb aims. Faint rings at the lower corners mark the resting stick positions — touch near one and the stick snaps to it; touch elsewhere in that half of the screen and the stick appears under your thumb.

**SWAP**, **USE** and **R** sit in a vertical line in the bottom centre, between the sticks, so they stay out of the way of your thumbs.

**Auto-shoot** is on by default. The game fires at the nearest zombie you can see inside a faint ring around you. The ring is full size when you stand still and shrinks while you walk (it eases between the two). Pointing the aim stick picks a target, still inside the ring and in sight. Turn it off from the title screen, the pause menu, or the AUTO button (phones) if you want to fire only by pushing the right stick past the middle (or clicking / holding Space on a computer).
