# Groanyard — art spec (for Artur)

The game ships with plain placeholder shapes. Every placeholder is a **slot**. You draw the art, drop the PNG in `public/assets/`, put its file name in `public/assets/manifest.json`, and reload. No code changes are needed. If a file is missing or broken, the game quietly uses the placeholder.

## Golden rules

- **PNG with a transparent background.**
- **Top-down view, facing RIGHT (east).** The game rotates characters to aim, so draw each one once, facing right.
- **Draw at 2× the in-game size.** The manifest's `scale: 0.5` shrinks it back down, so it stays sharp on phones and big screens.
- **Same canvas size for every frame** of one character, and keep the character centred in it. The centre of the frame is where it stands.
- One map cell = 40 game units. A normal zombie is about 26 units across. Draw it about 52 px across on a 64 px frame.

## Characters (sprite sheets)

A sprite sheet is one PNG holding all frames in a grid, **left to right, then top to bottom**, numbered from 0. Every frame is the same size. The manifest lists which frame numbers make each animation.

| Slot | Frame size | Shown at | Animations (frame numbers in the default manifest) |
| --- | --- | --- | --- |
| `player` | 64 × 64 | ~32 units | Top-down person (head, shoulders, arms, legs, facing RIGHT). `idle` [0], `walk` [1–4] (leg/arm swing + bob), `shoot` [5], `reload` [6–7], `down` [8]. Do **not** draw a gun on the sheet — the game attaches the current weapon separately. |
| `zombie_walker` | 64 × 64 | ~26 units | `walk` [0–3], `tear` (pulling boards) [4–5], `attack` (swipe) [6–7] |
| `zombie_brute` | 96 × 96 | ~42 units | `walk` [0–3], `tear` [4–5], `attack` [6–7] |
| `zombie_skitter` | 48 × 48 | ~18 units | `walk` [0–3], `tear` [0–1], `attack` [4–5] |

Example: a player sheet that is 3 frames wide × 3 tall at 64 px is a 192 × 192 PNG. Frame 0 is top-left, frame 3 starts the second row, and frame 8 is bottom-right.

You can change the frame numbers, speeds (`fps`) and looping in the manifest to match what you drew. If you only draw `walk`, the game uses `walk` for everything that is missing.

**Animation names the game asks for:** `idle`, `walk`, `shoot`, `reload`, `down` (player), and `walk`, `tear`, `attack` (zombies). Extra animations you add are simply unused until we hook them up.

## Single images

| Slot | Size | What it is |
| --- | --- | --- |
| `station_gun` | 64 × 64 | Wall gun board |
| `station_perk` | 64 × 64 | Tonic machine |
| `station_power` | 64 × 64 | Power switch |
| `station_bench` | 64 × 64 | Overclocker |
| `station_crate` | 64 × 64 | Lucky Locker |
| `door_closed` | 80 × 80 | One cell of a closed buyable door |
| `window_board` | 80 × 12 | One board across a window |
| `drop_fullclip`, `drop_twicenice`, `drop_bigboom`, `drop_onetap`, `drop_boardblitz` | 56 × 56 | Power-up drops |
| `fx_muzzle`, `fx_spark`, `fx_goo` | 48 × 48, 8 × 8, 32 × 32 | Effects |

## Floor pictures (backgrounds)

- **Your own maps:** load the background picture and the colour collision picture in the map editor. The picture is saved inside the map file.
- **Built-in maps:** in `manifest.json` → `floorArt`, set `"farm/0"` (Cinder Farm ground floor), `"farm/1"` (hay loft) or `"house/0"`. Draw at **80 px per map cell**:
  - Cinder Farm: 42 × 34 cells → **3360 × 2720 px** for each floor
  - The House: 29 × 23 cells → **2320 × 1840 px**
- The game shrinks anything over 4096 px on a side.
- Lighting and shadows are added by the game. Draw the floor **fully lit**, and don't paint shadows or darkness into it.

## File naming

- Lowercase, no spaces: `player.png`, `zombie_brute.png`, `drop_onetap.png`, `floors/farm_ground.png`.
- Put them anywhere under `public/assets/` (for example `public/assets/sprites/`). In the manifest, the path is written from `public/assets/`, like `"file": "sprites/player.png"`.

## Example manifest entry

```json
"player": { "file": "sprites/player.png", "frameWidth": 64, "frameHeight": 64, "scale": 0.5,
  "anims": { "idle": { "frames": [0], "fps": 1 }, "walk": { "frames": [1,2,3,4], "fps": 10, "loop": true } } }
```

## Keep it original

Use your own names, characters and art. Don't copy logos, characters, maps or sounds from other games.


## Blood, props and easter egg

| Slot | Frame / size | What it is |
| --- | --- | --- |
| `fx_blood` | 16 × 16 sheet (8 frames) | Blood spray droplets |
| `fx_blood_decal` | 32 × 32 sheet (6 frames) | Floor blood stains that fade |
| `props` | 64 × 64 sheet | Furniture, cover, outdoor, decor and overlay tiles, left to right, then down. Order matches `src/sim/props.ts` (`table`, `chair`, `couch`…). |
| `egg_meteor` | 48 × 48 image | Meteor-wright rock (glowing stone). Top-down, original art. |

Guns you upload in the editor become the held sprite and the wall-buy picture. Built-in class silhouettes are used when a gun has no PNG.

## Sounds

See `SOUNDS.md`. Replace `public/assets/sounds/<id>.ogg` and `.mp3` with your own recordings, same file name.


## Zombie sheets (top-down, face RIGHT)

Replace the canvas placeholders by dropping files of the same name under `public/assets/` and pointing `public/assets/manifest.json` at them. The game rotates sprites to `z.ang`.

| Key | Frame size | Frames | Notes |
| --- | --- | --- | --- |
| `zombie_walker` | 64×64 | 16 | Default torn-clothes walker |
| `zombie_walker_b` | 64×64 | 16 | Colour variant |
| `zombie_walker_c` | 64×64 | 16 | Colour variant |
| `zombie_crawler` | 64×64 | 16 | Legless drag (blown off or Gas Gremlin) |
| `zombie_gremlin` | 64×64 | 16 | Gas Gremlin (crawler-style) |
| `zombie_brute` | 96×96 | 16 | Larger body |
| `zombie_skitter` | 64×64 | 16 | Hellhound / dog, 4-leg run |

Frame layout (same order as the player-style generator): 0–3 walk, 4–7 run, 8–9 window tear, 10–11 attack, 12 hit flinch, 13–15 death (fall + blood pool). Crawler/gremlin sheets use the crawler anim set (drag walk/run, no sprint stride). Stride is tied to the zombie’s BO1 speed tier (walk vs run/sprint).

Suggested in-world scale is slightly under the player (~0.5–0.7).

## Film Feel

| Key | Notes |
| --- | --- |
| `feel_reel` | Small gold film-reel pickup (hold USE). Hide in clever spots, not on top of Meteor-wright rocks. |

## Equipment stations

`station_nade`, `station_clay`, `station_sticky` — wall-buy icons for frags, claymores, and Cling-tex.

## HD art pass (Phase B, 3 Dec 2026)

Original generated art lives in `art-src/` (magenta-keyed JPGs). `python3 tools/build_art.py` keys, slices and composes it into `public/assets/hd/`:

- `player.png` 9×128 px frames, faces east. Upper body is the generated GTA2-style top-down torso (empty hands — the held weapon is drawn on top by the game); only the legs are drawn per frame, so only the legs animate.
- `zombie_walker(_b,_c).png`, `zombie_crawler.png`, `zombie_gremlin.png` 16×128, `zombie_brute.png` 16×192, `zombie_skitter.png` (hellhound) 16×96. Frame order: walk 0–3, run 4–7, tear 8–9, attack 10–11, hit 12, death 13–15.
- Stations 160 px: Pack-a-Lunch (`station_bench`), perk machines (`perk_jugg/speedy/tapioca/revive`, `station_perk` for the rest), box, power lever. Icons 128 px: trap panel, teleporter pad and core, frag / claymore / Cling-tex crates, Howie Knife, film reel.
- Floors: `floor_concrete/wood/carpet/checker.jpg` 256 px tileable (used when a map floor has no picture or paint).
- Menu: `room_wide.jpg`, `tv.png` (screen is transparent; the menu renders inside it), `mason_seated.png`, `mason_free.png`, `chair.png`. The protagonist is an original parody (“Alex Mace-on”), no real likeness, no real logos.

To replace any of these, drop a PNG with the same name and size into `public/assets/hd/`.

## Menu panels and online markers (code-drawn, no image files)

- The menu panels (Play, Online co-op, Sign in, High scores, Settings) are HTML drawn inside the TV's transparent screen with a green CRT style; no extra art needed.
- Online: teammates get a green ring and a name tag above them (red with "DOWN" when downed); your ring is blue. The room code and a team list (name, points, DOWN/OUT) sit at the top left of the HUD.
