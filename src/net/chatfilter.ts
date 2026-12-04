/* Global chat hygiene (M, Dec 4): trim + length cap, a small profanity mask, and a per-sender rate limit.
   The filter is a short word list with leetspeak folding; it masks, it doesn't block, and it will miss
   creative spellings. Parody game: keep it simple and $0, no moderation service. */
export const CHAT_MAX = 140;
/** Per sender: 3 messages at once, then one every 3 s (and the hub drops anything faster). */
export const CHAT_BURST = 3, CHAT_REFILL_MS = 3000;

const BAD = ['fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'asshole', 'bastard', 'whore', 'slut', 'fag', 'faggot', 'nigger', 'nigga', 'retard', 'twat', 'wank', 'wanker', 'motherfucker', 'bollocks', 'prick', 'kike', 'spic', 'chink', 'tranny', 'rape'];
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '+': 't', '8': 'b', '9': 'g', '|': 'i' };
const fold = (w: string) => w.toLowerCase().split('').map(ch => LEET[ch] ?? ch).join('').replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
const BADF = BAD.map(b => b.replace(/(.)\1+/g, '$1'));
/** Strong words are masked anywhere inside a word; the rest only as a whole word or with a common ending
 *  (so "cocktail", "Dickens" or "grape" pass). */
const STRONG = ['fuck', 'shit', 'cunt', 'niger', 'niga', 'fagot', 'motherfucker'];
const ENDS = ['', 's', 'es', 'er', 'ers', 'ed', 'ing', 'y', 'ies', 'head', 'face', 'hole'];
/** true if a single word (any case, leetspeak, repeated letters, a common ending like "wankers") is on the list */
export function isBad(word: string): boolean {
  const f = fold(word); if (!f) return false;
  if (STRONG.some(b => f.includes(b))) return true;
  return BADF.some(b => ENDS.some(e => f === b + e));
}
export function maskProfanity(text: string): string {
  return text.replace(/[^\s]+/g, w => (isBad(w) ? w[0] + '*'.repeat(Math.max(1, w.length - 1)) : w));
}
/** Trim, drop control / zero-width characters, collapse whitespace, cap length, mask. '' = nothing to send. */
export function cleanChat(t: unknown): string {
  if (typeof t !== 'string') return '';
  const s = t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX).trim();
  return s ? maskProfanity(s) : '';
}
/** Token bucket. take() is false when the sender is going too fast. */
export class RateBucket {
  tokens: number; last: number;
  constructor(public burst = CHAT_BURST, public refillMs = CHAT_REFILL_MS, now = Date.now()) { this.tokens = burst; this.last = now; }
  take(now = Date.now()): boolean {
    this.tokens = Math.min(this.burst, this.tokens + (now - this.last) / this.refillMs); this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1; return true;
  }
  waitMs(now = Date.now()): number { const t = Math.min(this.burst, this.tokens + (now - this.last) / this.refillMs); return t >= 1 ? 0 : Math.ceil((1 - t) * this.refillMs); }
}
