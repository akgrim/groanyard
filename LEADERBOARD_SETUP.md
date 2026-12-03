# Leaderboard and accounts: how they work, and how to share them online (optional)

## What works today with no setup

- **Sign in** with a name and a 4–6 digit PIN (menu TV → *Sign in*). *Random name* suggests a BO1-parody name. The PIN is never saved: the game stretches it with PBKDF2-SHA-256 and a random per-player salt and keeps only that hash. Names are family-friendly filtered and unique (ignoring case). Five wrong PINs in a row lock that name for 30 s, then longer.
- **Guests** can always play. They get a random guest name and their scores stay on their own device.
- **High scores** (menu TV → *High scores*): best round, points or kills, per map, one line per player. Scores are saved in the browser (IndexedDB), so today each phone or computer has its own board.
- Every score passes basic anti-cheat checks first (whole numbers only, no impossible round speed, kills no higher than the zombies the rounds could spawn, points no higher than those kills could pay).

Why only per device? A shared board needs a small server that stores data, and every free option needs someone to open an account. Nobody opened one for you while you were away, so the game ships with the shared board switched off and ready to plug in.

## Turn on a shared online board (free, about 15 minutes)

This uses Cloudflare Workers + Workers KV on the free plan. No card needed. At the time of writing the free plan allows 100,000 requests a day and 1,000 KV writes a day; each saved score uses 3 writes, so roughly 300 saved scores a day. Check Cloudflare's current free-plan limits before you start.

1. Make a free account at https://dash.cloudflare.com/sign-up.
2. In the dashboard, open **Workers & Pages → KV**, click **Create a namespace**, name it `groanyard`.
3. Open **Workers & Pages → Create → Create Worker**. Name it `groanyard-scores` and click **Deploy**.
4. Click **Edit code**, delete what is there, paste the whole of `leaderboard/worker.js` from this repo, and click **Deploy**.
5. In the worker, open **Settings → Bindings → Add → KV namespace**. Variable name: `GROANYARD` (capitals). Namespace: `groanyard`. Save.
6. Copy the worker's address, e.g. `https://groanyard-scores.yourname.workers.dev`.
7. In this repo, edit `public/leaderboard-config.json` to:
   ```json
   { "url": "https://groanyard-scores.yourname.workers.dev" }
   ```
   then commit and push. GitHub Pages redeploys on its own.

After that, signed-in players' names are unique across all devices (the worker stores the name, salt and hash, never the PIN), their scores go to the shared board, and the High scores screen says *Shared online board*. Guests stay on their own device. If the worker can't be reached, the game quietly falls back to the device board.

To switch it off again, set `"url": ""`.

## Using a different backend

Anything that speaks this small JSON API over HTTPS works (see `src/account/leaderboard.ts` and `leaderboard/worker.js`):

| Call | Body / reply |
|---|---|
| `GET /accounts/:name` | `{ "salt": "…" }`, or 404 if the name is free |
| `POST /accounts` | `{ name, key, salt, hash }` → 200 ok, 409 name taken, 403 wrong PIN |
| `POST /scores` | `{ name, map, round, kills, points, players, secs, guest, at, proof }` (proof = the account hash) → 200 |
| `GET /scores?map=keno&sort=round&n=20` | list of score entries, best first (`sort` = round, points or kills) |

The server should repeat the anti-cheat checks (the worker does) and allow CORS from the game's site.
