# Online co-op (how it works)

Free to run: no server of ours, no paid relay.

**Connecting.** The free public PeerJS broker (0.peerjs.com) only introduces two browsers. After that, game data goes straight between them over WebRTC data channels. Free public STUN servers (Google, Twilio) help the browsers find each other. There is **no TURN relay** (that costs money), so a few strict networks (some school/office wifi, some mobile carriers) can't connect. Players then see: *"Couldn't connect. The other player may be behind a strict network…"*.

**Rooms.** Host a room gives a 5-character code (no 0/O/1/I to avoid mix-ups). The code is in the lobby, in the pause menu and in the top-left of the HUD during the game. Join by code takes it in any case. Quick match tries public rooms QUICK1…QUICK6 and joins the first one that is open; if none will take you it hosts the first free one. Up to 4 players. Built-in maps only (a custom map file would have to be sent to everyone first).

**Who decides what.** The host's browser runs the one real simulation (the same deterministic 30 Hz sim as solo). Clients send their inputs; the host sends back what happened.

- Inputs: every tick, on the unreliable channel, each packet repeating the last 3 inputs so a lost packet costs nothing. The host keeps at most 4 queued inputs per client so lag can't pile up, and holds the last input (minus one-shot buttons) if one is late.
- Snapshots: 15 per second. The world is flattened into small keyed arrays (positions to 0.1 px for players, 1 px for zombies; angles rounded). Each snapshot is a **delta** against the newest snapshot that client has acknowledged: only changed keys, and for arrays only the changed slots. If a baseline is lost the host just sends a full one. Bullets are sent once (start point + velocity) and clients fly them locally.
- Events (shots, hits, buys, doors, banners, game over) go on the reliable channel.
- Your own movement is **predicted** right away and re-checked against each snapshot (unacknowledged inputs are replayed; small corrections are blended in). Everyone else is **interpolated** about 100 ms in the past, so they move smoothly.
- **Smoothing (Dec 3, 9 PM).** Snapshots are placed on the timeline by the host's tick (not by when they arrived), with a slowly averaged clock offset, so network jitter no longer turns into motion jitter. Remote players, zombies and thrown grenades are drawn 100 ms behind, blended between the two snapshots around that time. If the newer snapshot is late, things keep moving on their last velocity for up to 100 ms, then hold. Teleport-sized jumps (respawn, window entry, stairs) are never blended. Bullets are sent once and flown locally. Your own player is predicted and corrections glide in over ~70 ms. Snapshots are deltas with quantized numbers (0.1 px players, 1 px zombies, angles to 0.05 rad). The send rate is 15/s, with a per-client token bucket capped at 16 KB/s (1 s burst) that skips a snapshot only in a flood; the next delta catches up.
- **Measured (tests/net-smooth.test.ts).** One host and one client, 40 s of play, 60 ms one-way plus 0–120 ms random jitter (out-of-order arrivals) and 10 % loss on the fast channel, client drawing at 60 fps:

  | | before (arrival-time buffer) | after |
  |---|---|---|
  | frame-to-frame jerk of remote things (mean / 95th pct, px) | 0.16 / 1.00 | 0.04 / 0.21 |
  | frames where a moving remote thing froze | 8.8 % | 1.3 % |
  | drawn vs true position (mean / 95th pct, px) | 0.84 / 2.98 | 0.51 / 1.38 |
  | own-player correction per snapshot (mean / 95th pct, px) | 0.26 / 0.14 | 0.26 / 0.14 (unchanged; prediction was already exact) |
  | bandwidth host → client | 3.3 KB/s | 3.3 KB/s (no snapshots skipped) |

  About 6 % of frames were drawn with extrapolation (late packets). Real phones on real mobile networks weren't tested here (the build box blocks WebRTC UDP).
- In co-op you only see your own point popups, damage flashes and shop sounds. Teammates have name tags and a green ring; the HUD lists each player's points or DOWN/OUT. Downed players can be revived by holding Use. If you bleed out the camera follows a teammate.
- Pausing online only covers your screen; the game keeps going. If the host leaves, everyone gets "The host closed the room." If a client leaves, their player is removed and the game goes on.

**Bandwidth (measured).** Early rounds: about 1.5 KB/s down per client (two-browser test). Heavy case (4 players all firing, 12 zombies, 2 minutes in the headless measure): about 7.5 KB/s down per client at 15 snapshots/s. Inputs up: about 2 KB/s. The host uploads roughly that per client.

**Testing.** `tests/net.test.ts` runs 2, 3 and 4 player games over an in-memory network with 2-tick latency and 10 % packet loss, and checks convergence, prediction, lobby rules and the data budget. `npm run smoke:online` runs two real game windows over a BroadcastChannel stand-in (`?net=local`), and `node tools/online-smoke.mjs broker` checks the real broker. The build machine blocks UDP, so real WebRTC data was not exercised end to end there; try it on two devices.

**Limits / later.** No reconnect or host migration (the game ends cleanly instead). The host should keep the game on screen: browsers slow down hidden tabs, which would slow the game for everyone.

## Voice (walkie)

Push-to-talk audio rides separate PeerJS **media calls**, not the data connections: each call is its own RTCPeerConnection, so game packets, snapshots and the 30 Hz tick never share a channel with voice. Topology is a star: every client calls the host once (with its gated mic), the host calls every client with its own mic and re-sends each client's stream to the other clients (`relay: true` calls). 4 players = at most 3 calls per client and 3 + 6 on the host. Audio is Opus mono capped at about 20 kbps (SDP `maxaveragebitrate=20000`, `stereo=0`, `useinbandfec=1`, `usedtx=1`, `b=AS:24`, sender `maxBitrate`), so a talking player costs roughly 20 kbps up and the host about 60 kbps while all three clients talk. The mic opens on the first button press only; between presses the WebAudio gate sends silence (DTX makes that nearly free). Talking detection is a level meter on the incoming stream, so the 🔊 icon works the same for every receiver without any game message. `?net=local` signals real RTCPeerConnections over a BroadcastChannel for tests; `&voicewire=bus` hands streams between same-origin windows for browsers that block WebRTC UDP.

## Quick Play, always-online games and drop-in (Dec 3, 2026)

**Approach ($0).** The free public PeerJS broker only introduces browsers; it has no room list (`listAllPeers` is
switched off on the public server). So Quick Play uses a fixed set of well-known peer ids as the "room list":
`groanyard-v1-QUICK1` … `QUICK12`.

- Every solo game on a built-in map quietly claims a free QUICK id in the background (Settings: "Open my games to
  Quick Play", on by default). Nothing changes until someone joins; then the running game turns into the host
  (`GameScene.becomeHost`) and the world keeps running while paused, like any online game.
- Quick match opens one broker connection and dials all 12 ids at once. The first that answers and has a free seat
  wins (lobby or game in progress). If none does within ~8 s, it hosts a new QUICK lobby.
- Joining mid-game: the host adds a player to the sim (`Sim.addPlayer`) next to a living teammate and sends the joiner
  a `start` (with `mid: true`); full-state snapshots bring the newcomer's mirror up to date at once.
  From round 6 on a fresh joiner gets the Commando on top of the pistol, and at least 1500 points (BO1's respawn floor).
- Players who leave are parked (`gone`): out of the game, not respawned, not counted for zombie numbers or perk prices.
  The next joiner is offered their loadout and points, or a fresh start.
- Online Save and Quit (host only): saves the whole world plus who sat where, ends the room for everyone. "Host saved
  online game" on the title re-hosts it on a QUICK id with everyone except the host parked; the host can play on alone,
  and joiners choose to take over a parked player (loadout + points) or join fresh.

**Limits.** At most 12 public Quick Play games at a time worldwide (a 13th solo game just stays offline); a search can
take up to ~8 s; the public broker is a free community service with no uptime promise; there is no TURN relay, so some
strict networks (school, office, some mobile data) can't connect; private rooms (Host a room + code) are not listed in
Quick Play but are still joinable by code at any time; online saves live only on the host's device.
