/* Global chat + players-online hub (M + L, Dec 4). $0: no server. The first open Groanyard tab claims the
   well-known PeerJS id groanyard-v1-HUB on the free broker and becomes the hub; every other tab connects to
   it over WebRTC. The hub relays chat (keeps the last HUB_HISTORY messages in memory) and counts who is
   connected. When the hub tab closes, the others re-elect (first to claim the id wins) within a few seconds.
   Limits (documented in ONLINE-LIMITS.md): history is lost when the hub tab closes; at most HUB_MAX tabs;
   players on strict networks that can't reach the hub peer don't see chat and aren't counted. */
import { cleanChat, RateBucket } from './chatfilter';
import { cleanName } from './session';

/** M3: last 100 messages or 1 MB of JSON, whichever is smaller */
export const HUB_HISTORY = 100, HUB_BYTES = 1 << 20, HUB_MAX = 60, HUB_TIMEOUT_MS = 45000, HUB_PING_MS = 15000;
export interface ChatMsg { n: string; x: string; at: number }
interface Member { name: string; send: (m: any) => void; seen: number; bucket: RateBucket }

export class HubCore {
  members = new Map<string, Member>();
  hist: ChatMsg[] = [];
  selfBucket: RateBucket;
  constructor(public selfName: string, public onLocal: (m: any) => void, public now: () => number = () => Date.now()) { this.selfBucket = new RateBucket(undefined, undefined, now()); }
  count() { return this.members.size + 1; }
  join(id: string, send: (m: any) => void): boolean {
    if (!this.members.has(id) && this.members.size >= HUB_MAX - 1) { send({ t: 'full' }); return false; }
    this.members.set(id, { name: 'Player', send, seen: this.now(), bucket: new RateBucket(undefined, undefined, this.now()) });
    send({ t: 'hist', m: this.hist });
    this.broadcastCount(); return true;
  }
  leave(id: string) { if (this.members.delete(id)) this.broadcastCount(); }
  handle(id: string, msg: any) {
    const m = this.members.get(id); if (!m || !msg || typeof msg !== 'object') return;
    m.seen = this.now();
    if (msg.t === 'hi') m.name = cleanName(msg.name) || m.name;
    else if (msg.t === 'say') {
      if (!m.bucket.take(this.now())) { m.send({ t: 'slow', ms: m.bucket.waitMs(this.now()) }); return; }
      this.post(m.name, msg.x);
    }
  }
  /** The hub's own player says something (same filter + limit). Returns false if too fast / empty. */
  say(text: string): boolean { if (!cleanChat(text) || !this.selfBucket.take(this.now())) return false; this.post(this.selfName, text); return true; }
  private post(name: string, text: unknown) {
    const x = cleanChat(text); if (!x) return;
    const msg: ChatMsg = { n: name, x, at: this.now() };
    this.hist.push(msg); trimLog(this.hist);
    this.send({ t: 'msg', m: msg });
  }
  private send(m: any) { for (const v of this.members.values()) v.send(m); this.onLocal(m); }
  broadcastCount() { this.send({ t: 'count', n: this.count() }); }
  /** Drop members that went silent (their tab froze or the network died without a close). */
  sweep() { const t = this.now(); let gone = false; for (const [id, m] of this.members) if (t - m.seen > HUB_TIMEOUT_MS) { this.members.delete(id); gone = true; } if (gone) this.broadcastCount(); }
}

/** Drop oldest until <= HUB_HISTORY messages and <= HUB_BYTES of JSON. */
export function trimLog(h: ChatMsg[]) { while (h.length > HUB_HISTORY) h.shift(); let b = JSON.stringify(h).length; while (h.length && b > HUB_BYTES) b -= JSON.stringify(h.shift()).length + 1; return h; }
