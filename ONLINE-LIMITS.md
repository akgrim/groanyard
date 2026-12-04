# Global chat and "players online" (items M and L, Dec 4)

Both run on one **$0 hub**, with no server of our own, no account and no paid service.

How it works
- The first open Groanyard tab claims the well-known PeerJS id `groanyard-v1-HUB` on the free public PeerJS broker and becomes the **hub**. Every other tab connects to it directly over WebRTC (free public STUN, same as co-op).
- The hub relays chat to everyone and keeps the **last 100 messages or 1 MB** (whichever is smaller); each device also saves that log locally and a new relay starts from it, which new tabs get on connect.
- The hub counts the tabs connected to it. That number is the **N online** badge, shown on the title, menus, lobby, pause and game-over screens and hidden during gameplay.
- When the hub tab closes, the remaining tabs re-elect: each retries after 1 to 4 s and the first to claim the id becomes the new hub.

Chat rules (enforced by the sender and again by the hub)
- Trimmed, whitespace collapsed, control and zero-width characters stripped, **140 characters** max.
- **Rate limit**: a burst of 3 messages, then 1 every 3 s per sender. The hub drops anything faster and replies "Slow down".
- **Profanity filter**: a short word list with leetspeak and repeated-letter folding. It *masks* words (`f***`) and does not block the message. Creative spellings will get through, and a few innocent words that contain a strong word may be masked (the "Scunthorpe" problem).
- The chat is in the TV's 4th menu slot ("Global chat"). The slot is an assumption, because Artur's circled screenshot wasn't attached.

Accuracy and limits (honest)
- The count is **open tabs connected to the hub**, not unique people. Two tabs from one person count as 2. A frozen or backgrounded tab can stay counted for up to **45 s** after it stops pinging.
- Players on strict networks (some school, office or mobile data) that can't open a WebRTC link to the hub **don't see chat and aren't counted**. There is no TURN relay, because a TURN relay costs money.
- **History is lost** whenever the hub tab closes. Nothing is stored anywhere else.
- At most **60 tabs** per hub, because one browser relays for everyone. Past that, new tabs show "Chat is full".
- There's no moderation, reporting, blocking or accounts. Names are the player's display name, which anyone can change. The hub is an ordinary player's browser, so a modified client acting as hub could ignore the rate limit or the filter. Honest hubs enforce both.
- If two tabs race for the id during an election, the broker gives it to exactly one; the other connects as a member.
- Each open tab holds one extra connection to the free broker. That's fine at hobby scale. If the free broker is down, the badge hides and chat says it's offline.
