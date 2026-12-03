/* Optional shared sounds for Groanyard: a Cloudflare Worker using one free KV namespace.
   Setup steps: SHARED_SOUNDS_SETUP.md. Nothing secret lives in the game: the admin secret is a Worker secret
   (ADMIN_SECRET) that you type once into the game's admin Sound settings; it stays in that one browser.

   Public (anyone, cached):
     GET    /manifest                    -> { rev, files: [{ slot, name, id, size, type }] }
     GET    /file/<slot>/<name>?v=<id>   -> the audio file (immutable: id is a hash of the bytes)
   Admin (header  Authorization: Bearer <ADMIN_SECRET>):
     POST   /verify                      -> 200 if the secret is right
     PUT    /sounds/<slot>/<name>        body = the audio file
     DELETE /sounds/<slot>/<name>        remove one file
     DELETE /sounds/<slot>               remove every file of a slot (back to the built-in sound)
     DELETE /sounds                      remove everything (needs header  x-confirm: all)
   Free-plan cost: a publish is 2 KV writes (limit 1,000 a day). Players cost ~0 KV reads because the manifest and files are cached
   at the edge and in the browser. */
const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,PUT,POST,DELETE,OPTIONS',
  'access-control-allow-headers': 'authorization,content-type,x-confirm', 'access-control-max-age': '86400'
};
export const LIMITS = { fileBytes: 8 * 1024 * 1024, totalBytes: 120 * 1024 * 1024, files: 400, perSlot: 12 };
const SLOT_RE = /^[a-z0-9_]{1,64}$/, NAME_RE = /^[a-z0-9_]{1,80}\.(m4a|mp3|ogg|wav)$/;
const TYPES = { m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav' };
const MANIFEST_KEY = 'snd:manifest', FILE_KEY = (slot, name) => 'snd:f:' + slot + ':' + name;

const json = (v, status = 200, extra = {}) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...CORS, ...extra } });
const text = (m, status) => new Response(m, { status, headers: { 'content-type': 'text/plain', ...CORS } });

/** The file must really be audio of the kind its name says (first bytes), never just trust the name or content-type. */
export function sniff(ext, b) {
  const u = new Uint8Array(b), s = (o, t) => [...t].every((c, i) => u[o + i] === c.charCodeAt(0));
  if (u.length < 16) return false;
  if (ext === 'm4a') return s(4, 'ftyp');
  if (ext === 'ogg') return s(0, 'OggS');
  if (ext === 'wav') return s(0, 'RIFF') && s(8, 'WAVE');
  if (ext === 'mp3') return s(0, 'ID3') || (u[0] === 0xff && (u[1] & 0xe0) === 0xe0);
  return false;
}
export function uploadProblem(slot, name, bytes) {
  if (!SLOT_RE.test(slot)) return 'bad slot id';
  if (!NAME_RE.test(name)) return 'bad file name (use slot_01.m4a style, .m4a .mp3 .ogg .wav)';
  if (bytes.byteLength > LIMITS.fileBytes) return 'file too big (max 8 MB)';
  if (!sniff(name.split('.').pop(), bytes)) return 'that is not a real ' + name.split('.').pop() + ' file';
  return null;
}
async function sha(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d.slice(0, 8)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function same(a, b) { // constant-time string compare
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
const cacheStore = () => (typeof caches !== 'undefined' ? caches.default : null);
async function readManifest(KV) { return (await KV.get(MANIFEST_KEY, 'json')) || { rev: 0, files: [] }; }
async function writeManifest(KV, m) { m.rev = (m.rev || 0) + 1; await KV.put(MANIFEST_KEY, JSON.stringify(m)); }

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url), path = url.pathname.replace(/\/+$/, '') || '/', KV = env.GROANYARD, cache = cacheStore();
    try {
      if (req.method === 'GET' && path === '/manifest') {
        const key = new Request(url.origin + '/manifest');
        const hit = cache && await cache.match(key); if (hit) return hit;
        const m = await readManifest(KV);
        const res = json(m, 200, { 'cache-control': 'public, max-age=60' });
        if (cache) await cache.put(key, res.clone());
        return res;
      }
      if (req.method === 'GET' && path.startsWith('/file/')) {
        const [slot, name] = path.slice(6).split('/');
        if (!SLOT_RE.test(slot || '') || !NAME_RE.test(name || '')) return text('not found', 404);
        const key = new Request(url.origin + url.pathname + url.search);
        const hit = cache && await cache.match(key); if (hit) return hit;
        const { value, metadata } = await KV.getWithMetadata(FILE_KEY(slot, name), 'arrayBuffer');
        if (!value) return text('not found', 404);
        const res = new Response(value, { headers: { 'content-type': TYPES[name.split('.').pop()], 'cache-control': 'public, max-age=31536000, immutable', etag: '"' + (metadata && metadata.id) + '"', ...CORS } });
        if (cache) await cache.put(key, res.clone());
        return res;
      }
      // ---- admin only from here ----
      const secret = env.ADMIN_SECRET;
      if (!secret || secret.length < 16) return text('admin secret is not set on this worker (SHARED_SOUNDS_SETUP.md, step 6)', 503);
      const given = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
      if (!same(given, secret)) return text('wrong secret', 401);
      if (req.method === 'POST' && path === '/verify') return json({ ok: true });
      if (path === '/sounds' || path.startsWith('/sounds/')) {
        const [, , slot, name] = path.split('/');
        const m = await readManifest(KV);
        const drop = async f => { await KV.delete(FILE_KEY(f.slot, f.name)); if (cache) await cache.delete(new Request(url.origin + '/file/' + f.slot + '/' + f.name + '?v=' + f.id)); };
        if (req.method === 'PUT' && slot && name) {
          const bytes = await req.arrayBuffer(), why = uploadProblem(slot, name, bytes);
          if (why) return text(why, 400);
          const old = m.files.find(f => f.slot === slot && f.name === name);
          const total = m.files.reduce((a, f) => a + f.size, 0) - (old ? old.size : 0) + bytes.byteLength;
          if (total > LIMITS.totalBytes) return text('shared storage is full (120 MB cap)', 413);
          if (!old && m.files.length >= LIMITS.files) return text('too many files', 413);
          if (!old && m.files.filter(f => f.slot === slot).length >= LIMITS.perSlot) return text('too many files in that slot', 413);
          const id = await sha(bytes), ext = name.split('.').pop(), entry = { slot, name, id, size: bytes.byteLength, type: TYPES[ext] };
          await KV.put(FILE_KEY(slot, name), bytes, { metadata: { id } });
          m.files = m.files.filter(f => !(f.slot === slot && f.name === name)); m.files.push(entry);
          await writeManifest(KV, m);
          if (cache) await cache.delete(new Request(url.origin + '/manifest'));
          return json(entry);
        }
        if (req.method === 'DELETE') {
          if (!slot && req.headers.get('x-confirm') !== 'all') return text('send header x-confirm: all to delete everything', 400);
          const gone = m.files.filter(f => (!slot || f.slot === slot) && (!name || f.name === name));
          for (const f of gone) await drop(f);
          m.files = m.files.filter(f => !gone.includes(f));
          if (gone.length) await writeManifest(KV, m);
          if (cache) await cache.delete(new Request(url.origin + '/manifest'));
          return json({ removed: gone.length });
        }
      }
      return text('not found', 404);
    } catch (e) { return text('server error', 500); }
  }
};
