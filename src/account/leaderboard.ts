/* High scores: high round, kills and points, per map. A pluggable adapter: scores always go to
   this device (IndexedDB); if a shared board is configured (LEADERBOARD_SETUP.md) signed-in
   players' scores also go there. Guests stay local. */
import { KV } from './store';
import { D } from '../sim/data';

export interface ScoreEntry { name: string; map: string; round: number; kills: number; points: number; players: number; secs: number; guest: boolean; at: number; proof?: string }
export type SortKey = 'round' | 'points' | 'kills';
export interface LeaderboardAdapter { submit(e: ScoreEntry): Promise<void>; top(map: string, sort: SortKey, n: number): Promise<ScoreEntry[]> }

function roundCount(r: number, players: number) {
  const c: any = (D as any).roundCount || {}, extra = Math.max(0.5, players - 1) * 6;
  if (r < 10) return Math.floor(((c.base || 24) + extra * Math.max(1, r / 5)) * ((c.earlyMult && c.earlyMult[r]) ?? 1));
  return Math.min(c.max || 2000, Math.floor((c.base || 24) + extra * (r / 5) * r * (c.lateQuad || 0.15)));
}

/** Basic anti-cheat: reject scores that this game can't produce. null = looks fine. */
export function scoreProblem(e: ScoreEntry): string | null {
  const ints = [e.round, e.kills, e.points, e.players, e.secs];
  if (ints.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || Math.floor(v) !== v)) return 'bad numbers';
  if (e.players < 1 || e.players > 4) return 'bad player count';
  if (e.round < 1 || e.round > 999) return 'bad round';
  if (typeof e.map !== 'string' || !/^[\w-]{1,40}$/.test(e.map)) return 'bad map';
  // every round needs a break plus some fighting; 12 s per round is far below what anyone can do
  if (e.secs < (e.round - 1) * 12) return 'too fast';
  let maxKills = 0; for (let r = 1; r <= e.round; r++) maxKills += roundCount(r, e.players) + 30;
  if (e.kills > maxKills) return 'too many kills';
  // points: start money + kill payout + 10 per hit (tougher zombies take more hits later) + window/nuke/carpenter bonuses
  if (e.points > 500 + e.kills * (130 + 10 * (10 + e.round * 4)) + e.round * 3000) return 'too many points';
  if (e.round >= 3 && e.kills === 0 && e.players === 1) return 'no kills';
  return null;
}

const keyOf = (e: ScoreEntry) => `${e.map}|${e.name.toLowerCase()}|${e.at}`;
export function sortScores(list: ScoreEntry[], sort: SortKey) {
  return list.slice().sort((a, b) => (b[sort] - a[sort]) || (b.round - a.round) || (b.points - a.points) || (a.at - b.at));
}

export class LocalBoard implements LeaderboardAdapter {
  constructor(private kv: KV) {}
  async submit(e: ScoreEntry) { if (scoreProblem(e)) return; await this.kv.put('scores', keyOf(e), e); }
  async top(map: string, sort: SortKey, n: number) {
    const all = (await this.kv.all<ScoreEntry>('scores')).filter(e => e.map === map && !scoreProblem(e));
    // one line per player name: their best for this sort
    const best = new Map<string, ScoreEntry>();
    for (const e of sortScores(all, sort)) if (!best.has(e.name.toLowerCase())) best.set(e.name.toLowerCase(), e);
    return [...best.values()].slice(0, n);
  }
}

/** A shared board on any small HTTPS service that speaks this JSON API (see LEADERBOARD_SETUP.md):
    POST {base}/scores  body ScoreEntry (+ proof = account hash)  -> 200
    GET  {base}/scores?map=keno&sort=round&n=20               -> ScoreEntry[] */
export class RemoteBoard implements LeaderboardAdapter {
  constructor(private base: string, private f: typeof fetch = (...a) => fetch(...a)) {}
  async submit(e: ScoreEntry) {
    const r = await this.f(`${this.base}/scores`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e) });
    if (!r.ok) throw new Error('remote ' + r.status);
  }
  async top(map: string, sort: SortKey, n: number) {
    const r = await this.f(`${this.base}/scores?map=${encodeURIComponent(map)}&sort=${sort}&n=${n}`);
    if (!r.ok) throw new Error('remote ' + r.status);
    const list = (await r.json()) as ScoreEntry[];
    return Array.isArray(list) ? list.filter(e => !scoreProblem(e)).slice(0, n) : [];
  }
}

export class Leaderboard {
  lastSource: 'online' | 'device' = 'device';
  constructor(public local: LeaderboardAdapter, public remote: LeaderboardAdapter | null = null) {}
  async submit(e: ScoreEntry): Promise<{ saved: boolean; shared: boolean; why?: string }> {
    const why = scoreProblem(e); if (why) return { saved: false, shared: false, why };
    await this.local.submit(e);
    if (this.remote && !e.guest) { try { await this.remote.submit(e); return { saved: true, shared: true }; } catch { /* offline: kept on this device */ } }
    return { saved: true, shared: false };
  }
  async top(map: string, sort: SortKey, n = 10) {
    if (this.remote) { try { const l = await this.remote.top(map, sort, n); this.lastSource = 'online'; return l; } catch { /* fall back */ } }
    this.lastSource = 'device';
    return this.local.top(map, sort, n);
  }
}
