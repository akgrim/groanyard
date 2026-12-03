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

The game reads the same `groanyard-map` v1 `.json` the PocketOS level editor exports. That includes background pictures, the colour collision grid, windows with directions, doors with prices, stairs to other floors, guns, tonics, power, the Overclocker, Lucky Locker spots, and player and zombie spawns. Use **Load a map file** on the title screen.

## Map editor

Open it with **Map editor** on the title screen (or go to `…/?editor`). It works on phones (portrait or landscape) and computers.

1. **Pictures and files → Background picture**: your drawn floor plan. An empty floor takes its size from it (tile size defaults to 32 picture pixels per cell).
2. **Collision picture**: the same size as the background, painted in solid colours: red walls, green windows, blue buyable doors, yellow stairs, magenta zombie spawn zone, cyan player start. Anything else is walkable. Touching cells of one colour group into one window or door. **Download colour template** shows the colours, and **Colour legend** lets you change them (the picture is re-read).
3. **Paint** walls, windows, doors, stairs and spawns, or **Walkable / erase**, with brush sizes 1/2/3/5.
4. **Place** wall guns (weapon, price, ammo price), tonic machines (tonic, price, needs power), the power switch, Lucky Locker spots, the Overclocker, zombie spawn points, and the player start. Drag a box for **Stairs**: set which way is up and which floor they lead to. A second floor is added if needed.
5. **Select** to tap things, drag them, nudge with the arrow buttons, rotate, or delete. A window's "Zombies come from" arrow sets where they climb in. Doors show which areas they join.
6. Pinch or mouse wheel to zoom. Drag empty space (or use **Pan**, right-drag or Space+drag) to scroll. Undo/Redo (Ctrl+Z / Ctrl+Y) go back 80 steps.
7. **▶ Play test** runs the map. **EDIT** (top right), or **Back to editor** in the pause or game-over menu, returns to the editor.

Everything autosaves on the device (IndexedDB, so big pictures fit). **Save map (.json)** downloads the same `groanyard-map` v1 file the PocketOS editor uses, so maps move both ways. **Download this floor's collision PNG** gives you the colour grid to paint over in an art app.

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
