/* Username + PIN accounts. The PIN never leaves this function in plain form: it is stretched with
   PBKDF2-SHA-256 and a random per-user salt, and only the salt and hash are stored. */
import { KV } from './store';
import { nameProblem } from './names';

export interface UserRec { name: string; key: string; salt: string; hash: string; created: number }
export type SignInResult = { ok: true; created: boolean; user: UserRec } | { ok: false; why: string };

/** Optional shared registry so names are unique across devices (see LEADERBOARD_SETUP.md). */
export interface RemoteAccounts {
  saltFor(key: string): Promise<string | null>;
  claim(rec: { name: string; key: string; salt: string; hash: string }): Promise<'ok' | 'taken' | 'wrong'>;
}

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const nameKey = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');
export const pinProblem = (pin: string) => (/^\d{4,6}$/.test(pin) ? null : 'The PIN must be 4 to 6 digits.');
export const PIN_ROUNDS = 60000;

export async function hashPin(pin: string, saltHex: string, rounds = PIN_ROUNDS): Promise<string> {
  const c = globalThis.crypto.subtle;
  const key = await c.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const salt = new Uint8Array(saltHex.match(/../g)!.map(h => parseInt(h, 16)));
  return hex(await c.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256));
}
export function newSalt() { const a = new Uint8Array(16); globalThis.crypto.getRandomValues(a); return hex(a); }

/** Built-in Admin profile (client-side only, not real security): only the salted PBKDF2 hash ships, never the PIN. */
export const ADMIN_REC: UserRec = { name: 'Admin', key: 'admin', salt: 'a9df63ef2df031a978d36ec029ba2cb3', hash: 'cb7e3569e4fec98046abbb37c1ce898cf0f46c82b6358f8a09bffdf82b137698', created: 0 };
export const isAdminUser = (u: { key?: string; name?: string } | null | undefined) => !!u && (u.key === ADMIN_REC.key || nameKey(u.name || '') === ADMIN_REC.key);

export class Accounts {
  private fails = new Map<string, { n: number; until: number }>();
  constructor(private kv: KV, private remote: RemoteAccounts | null = null, private now = () => Date.now()) {}
  async exists(name: string) { return !!(await this.kv.get<UserRec>('users', nameKey(name))); }
  /** Signs in, or creates the account if the name is free. */
  async signIn(name: string, pin: string): Promise<SignInResult> {
    const np = nameProblem(name); if (np) return { ok: false, why: np };
    const pp = pinProblem(pin); if (pp) return { ok: false, why: pp };
    const key = nameKey(name);
    const f = this.fails.get(key);
    if (f && f.until > this.now()) return { ok: false, why: `Too many wrong PINs. Try again in ${Math.ceil((f.until - this.now()) / 1000)} s.` };
    if (key === ADMIN_REC.key) {
      // permanent built-in profile: cannot be created, claimed or overwritten, checked against the shipped hash
      if (await hashPin(pin, ADMIN_REC.salt) === ADMIN_REC.hash) { this.fails.delete(key); return { ok: true, created: false, user: { ...ADMIN_REC } }; }
      const n = (f?.n || 0) + 1; this.fails.set(key, { n, until: n >= 5 ? this.now() + 30000 * (n - 4) : 0 });
      return { ok: false, why: 'That name is taken, or the PIN is wrong.' };
    }
    let rec = await this.kv.get<UserRec>('users', key);
    let created = false;
    if (!rec && this.remote) {
      try { const salt = await this.remote.saltFor(key); if (salt) rec = { name: name.trim(), key, salt, hash: '', created: 0 }; } catch { /* offline: local only */ }
    }
    if (rec) {
      const h = await hashPin(pin, rec.salt);
      let good = rec.hash ? h === rec.hash : false;
      if (!rec.hash && this.remote) { try { good = (await this.remote.claim({ name: rec.name, key, salt: rec.salt, hash: h })) === 'ok'; } catch { good = false; } }
      if (!good) {
        const n = (f?.n || 0) + 1;
        this.fails.set(key, { n, until: n >= 5 ? this.now() + 30000 * (n - 4) : 0 });
        return { ok: false, why: 'That name is taken, or the PIN is wrong.' };
      }
      this.fails.delete(key);
      if (!rec.hash) { rec = { ...rec, hash: h, created: this.now() }; await this.kv.put('users', key, rec); }
    } else {
      const salt = newSalt(), hash = await hashPin(pin, salt);
      rec = { name: name.trim(), key, salt, hash, created: this.now() };
      if (this.remote) {
        try { const r = await this.remote.claim({ name: rec.name, key, salt, hash }); if (r !== 'ok') return { ok: false, why: 'That name is taken. Try another.' }; } catch { /* offline: keep it local */ }
      }
      await this.kv.put('users', key, rec); created = true;
    }
    return { ok: true, created, user: rec };
  }
}
