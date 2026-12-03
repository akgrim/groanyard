/* Optional shared leaderboard for Groanyard: a Cloudflare Worker using one free KV namespace.
   Free tier is plenty for a hobby game. Setup steps: LEADERBOARD_SETUP.md.
   API (what the game calls):
     GET  /accounts/:key          -> { salt }            404 if the name is free
     POST /accounts               { name, key, salt, hash } -> 200 ok | 409 taken | 403 wrong PIN
     POST /scores                 ScoreEntry (+ proof = the account hash) -> 200
     GET  /scores?map=&sort=&n=   -> ScoreEntry[]
   The PIN itself never reaches this server: the game sends only a salted PBKDF2 hash. */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' };
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...CORS } });
const KEEP = 200; // best entries kept per map and sort

function scoreProblem(e) {
  const ints = [e.round, e.kills, e.points, e.players, e.secs];
  if (ints.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || Math.floor(v) !== v)) return 'bad numbers';
  if (e.players < 1 || e.players > 4 || e.round < 1 || e.round > 999) return 'bad range';
  if (typeof e.map !== 'string' || !/^[\w-]{1,40}$/.test(e.map)) return 'bad map';
  if (typeof e.name !== 'string' || e.name.length < 3 || e.name.length > 16) return 'bad name';
  if (e.secs < (e.round - 1) * 12) return 'too fast';
  if (e.kills > e.round * (60 + e.round * e.players * 6)) return 'too many kills';
  if (e.points > 500 + e.kills * (130 + 10 * (10 + e.round * 4)) + e.round * 3000) return 'too many points';
  return null;
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url), path = url.pathname.replace(/\/+$/, '');
    const KV = env.GROANYARD;
    try {
      if (req.method === 'GET' && path.startsWith('/accounts/')) {
        const a = await KV.get('acct:' + decodeURIComponent(path.slice(10)).toLowerCase(), 'json');
        return a ? json({ salt: a.salt }) : json({ error: 'free' }, 404);
      }
      if (req.method === 'POST' && path === '/accounts') {
        const b = await req.json();
        if (!b || typeof b.key !== 'string' || !/^[0-9a-f]{32}$/.test(b.salt) || !/^[0-9a-f]{64}$/.test(b.hash)) return json({ error: 'bad' }, 400);
        const k = 'acct:' + b.key.toLowerCase(), a = await KV.get(k, 'json');
        if (!a) { await KV.put(k, JSON.stringify({ name: String(b.name).slice(0, 16), salt: b.salt, hash: b.hash, at: Date.now() })); return json({ ok: true }); }
        if (a.salt !== b.salt) return json({ error: 'taken' }, 409);
        return a.hash === b.hash ? json({ ok: true }) : json({ error: 'wrong' }, 403);
      }
      if (req.method === 'POST' && path === '/scores') {
        const e = await req.json(), why = scoreProblem(e || {});
        if (why) return json({ error: why }, 400);
        const a = await KV.get('acct:' + e.name.toLowerCase(), 'json');
        if (!a || a.hash !== e.proof) return json({ error: 'sign in first' }, 403);
        const clean = { name: a.name, map: e.map, round: e.round, kills: e.kills, points: e.points, players: e.players, secs: e.secs, guest: false, at: Date.now() };
        for (const sort of ['round', 'points', 'kills']) {
          const k = `top:${e.map}:${sort}`, list = (await KV.get(k, 'json')) || [];
          const others = list.filter(x => x.name.toLowerCase() !== clean.name.toLowerCase());
          const mine = list.find(x => x.name.toLowerCase() === clean.name.toLowerCase());
          const best = !mine || clean[sort] > mine[sort] ? clean : mine;
          others.push(best);
          others.sort((x, y) => (y[sort] - x[sort]) || (y.round - x.round) || (x.at - y.at));
          await KV.put(k, JSON.stringify(others.slice(0, KEEP)));
        }
        return json({ ok: true });
      }
      if (req.method === 'GET' && path === '/scores') {
        const map = url.searchParams.get('map') || 'keno', sort = ['round', 'points', 'kills'].includes(url.searchParams.get('sort')) ? url.searchParams.get('sort') : 'round';
        const n = Math.max(1, Math.min(100, Number(url.searchParams.get('n')) || 20));
        if (!/^[\w-]{1,40}$/.test(map)) return json([], 200);
        return json(((await KV.get(`top:${map}:${sort}`, 'json')) || []).slice(0, n));
      }
      return json({ error: 'not found' }, 404);
    } catch (err) { return json({ error: 'server' }, 500); }
  }
};
