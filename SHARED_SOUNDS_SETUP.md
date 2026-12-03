# Shared sounds: make admin uploads play for every player (free, about 10 minutes)

Today an upload in **Admin → Sound settings** only plays on the device you uploaded it from. This page turns on **shared sounds**: you upload once and every player's game picks it up the next time they open it.

**Cost: $0.** It uses a free Cloudflare Worker and a free Workers KV store. No card is needed. **Nothing secret goes into the game's code.** The admin secret lives only inside Cloudflare and in the one browser you type it into.

Until you do this, the feature is switched off and the game behaves exactly as before.

> **Don't want to do any of this?** Skip it. Send me the sound files (any name; tell me which gun or sound each one is for) and I commit them into the game as built-in sounds. Everyone gets them on the next deploy. You can do both: a file you upload as admin still wins on your own device.

## Which sound plays (highest first)

1. A sound you uploaded on **this** device (so you can always test your own).
2. A **shared** sound published by the admin.
3. The built-in sound shipped with the game.
4. The computer-made default.

## Steps

You can reuse the Cloudflare account and the `groanyard` KV namespace from `LEADERBOARD_SETUP.md`. If you haven't done that yet, do step 1 and 2 here and you're set for both.

1. Make a free account at https://dash.cloudflare.com/sign-up (skip if you have one).
2. **Workers & Pages → KV → Create a namespace**, name it `groanyard` (skip if it exists).
3. **Workers & Pages → Create → Create Worker**. Name it `groanyard-sounds`. Click **Deploy**.
4. Click **Edit code**, delete what is there, paste the whole of `shared-sounds/worker.js` from this repo, click **Deploy**.
5. In that worker open **Settings → Bindings → Add → KV namespace**. Variable name: `GROANYARD` (capitals). Namespace: `groanyard`. Save.
6. Still in **Settings**, open **Variables and Secrets → Add**. Type: **Secret**. Name: `ADMIN_SECRET`. Value: a long random phrase, at least 16 characters (a password manager's generated one is perfect, or three random words with numbers). **Write it down somewhere private.** Save and deploy.
7. Copy the worker's address, e.g. `https://groanyard-sounds.yourname.workers.dev`.
8. In this repo edit `public/shared-sounds-config.json` to:
   ```json
   { "url": "https://groanyard-sounds.yourname.workers.dev" }
   ```
   then commit and push (or tell me the address and I'll do it). GitHub Pages redeploys by itself.
9. Open the game, sign in as Admin, go to **Sound settings**. At the top there is now a **Shared sounds** box. Type the admin secret and press **Save secret**. It says "Secret accepted". The secret is stored in this browser only; to remove it from a device, clear the field and press Save secret again.
10. Press **Publish all my uploads now** to share what you've already uploaded. From then on every upload, replace, delete and reset in Sound settings is mirrored for everyone automatically (switch **Share my uploads with everyone** off to work privately).

## How it behaves

- **Players** download a small manifest when the game opens, then only the files that are new or changed. Files are saved on their device by content hash, so each file downloads once, and the game still has them offline.
- **Speed of updates:** after you publish, other players see it in about a minute if the game is open, or on their next visit.
- **Your own device** always plays your own upload first (so you can try a replacement before sharing it). The slot list says "shared sound (for everyone)" when a shared one is playing.
- **Removing:** *Reset* on a slot removes its shared copy too. **Remove all shared sounds** wipes everything and the built-ins come back.

## Limits (Cloudflare free plan, checked against their docs when this was written; check the current numbers)

| What | Free allowance | What the game uses |
|---|---|---|
| Worker requests | 100,000 / day | 1 manifest request per player visit, plus new files only. Cached in the browser and at Cloudflare. |
| KV reads | 100,000 / day | Close to zero: the manifest (60 s) and files (1 year, keyed by hash) are served from Cloudflare's cache. |
| KV writes | 1,000 / day | 2 per published file. Publishing 30 files is 60 writes. |
| KV storage | 1 GB | The worker refuses more than 120 MB, 12 files per slot, 400 files total, 8 MB per file. |

If you ever blow a limit, the worker just returns an error, the game keeps its saved copies, and nothing costs money. If Cloudflare is unreachable, the game plays from saved copies or the built-in sounds.

## Safety

- Only a request carrying the admin secret can add, replace or delete anything. Wrong secret: refused. No secret set on the worker: it refuses all writes.
- The worker checks that each upload really is `.m4a`, `.mp3`, `.ogg` or `.wav` (by its first bytes, not just the name), under 8 MB, with a safe slot and file name.
- Anyone can **listen** to a shared sound (that's the point), so don't publish anything private.
- Use a long secret. If it leaks, change `ADMIN_SECRET` in Cloudflare (step 6) and re-enter it on your device.
- Supported audio: use `.m4a` (AAC) for the best phone support. The game refuses files a device can't decode.

## Turn it off

Set `"url": ""` in `public/shared-sounds-config.json` and push. The game goes back to local-only uploads and built-ins.

## For developers

`shared-sounds/worker.js` API (admin calls send `Authorization: Bearer <secret>`):

| Call | Result |
|---|---|
| `GET /manifest` | `{ rev, files: [{ slot, name, id, size, type }] }` (public, cached 60 s) |
| `GET /file/<slot>/<name>?v=<id>` | the audio (public, immutable) |
| `POST /verify` | 200 if the secret is right |
| `PUT /sounds/<slot>/<name>` | publish or replace one file (body = file bytes) |
| `DELETE /sounds/<slot>[/<name>]` | remove a slot or one file |
| `DELETE /sounds` + `x-confirm: all` | remove everything |

Tests: `tests/shared-sounds-worker.test.ts`, `tests/shared-sounds-client.test.ts`; end-to-end: `npm run smoke:shared` (real worker code with an in-memory store: admin publishes through the UI, a brand-new player plays it).
