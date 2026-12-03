// Admin publishes a gun sound through the UI to a (local, in-memory) shared-sounds worker; a different, fresh player
// then loads the game and the shared file plays; a local upload on that player still wins; removing it falls back to built-in.
// Run after `npx vite build`: node tools/shared-sounds-smoke.mjs
import { chromium } from 'playwright-core';
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import worker from '../shared-sounds/worker.js';
const PORT = 4197, URL0 = `http://127.0.0.1:${PORT}/`, WPORT = 4198, SECRET = 'smoke-secret-0123456789abcdef';
// the real worker code, in-memory KV
const kv = new Map(), writes = { n: 0 };
const KV = { async get(k, t) { const e = kv.get(k); return e ? (t === 'json' ? JSON.parse(e.v) : e.v) : null; }, async getWithMetadata(k) { const e = kv.get(k); return { value: e ? e.v : null, metadata: e && e.m }; }, async put(k, v, o) { writes.n++; kv.set(k, { v, m: o && o.metadata }); }, async delete(k) { kv.delete(k); } };
const wsrv = createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const r = await worker.fetch(new Request('http://127.0.0.1:' + WPORT + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), { GROANYARD: KV, ADMIN_SECRET: SECRET });
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(WPORT);
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
if (!existsSync('/tmp/gs/tone.m4a')) { mkdirSync('/tmp/gs', { recursive: true }); execSync('ffmpeg -y -loglevel error -f lavfi -i sine=frequency=440:duration=0.4 -c:a aac /tmp/gs/tone.m4a'); }
const m4a = readFileSync('/tmp/gs/tone.m4a').toString('base64');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const errs = [];
async function player(admin) {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  await ctx.route('**/shared-sounds-config.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ url: 'http://127.0.0.1:' + WPORT }) }));
  const page = await ctx.newPage(); page.on('pageerror', e => errs.push(String(e)));
  await page.goto(URL0); await page.waitForFunction('window.__gyReady === true'); await sleep(1000);
  if (admin) { await page.evaluate(() => document.getElementById('m-account').click()); await page.fill('#ac-name', 'Admin'); await page.fill('#ac-pin', '7315'); await page.evaluate(() => document.getElementById('ac-signin').click()); await sleep(1500); }
  return page;
}
const fire = async (page, n = 1000) => { await page.evaluate(() => { const sc = window.__gy.scene, o = sc.input2.sample; if (!sc.__patched) { sc.__patched = 1; sc.input2.sample = function (...a) { return { ...o.apply(this, a), fire: window.__hold ? 1 : 0 }; }; } window.__gyAU.playLog.length = 0; window.__hold = true; }); await sleep(n); await page.evaluate(() => { window.__hold = false; }); return page.evaluate(() => window.__gyAU.playLog.map(x => x.slot + ':' + x.from)); };
// 1. the admin has not typed the secret: nothing is published
const admin = await player(true);
await admin.evaluate(() => window.__gyStart('keno', 7)); await sleep(2000);
const wid = await admin.evaluate(() => { const p = window.__gy.sim().world.players[window.__gy.me()]; return p.weapons[p.cur].id; });
const slot = `gun_${wid}_fire`;
await admin.evaluate(() => window.__gySoundAdmin.open());
ok(await admin.evaluate(() => !document.getElementById('sa-shared-ctl').classList.contains('hidden')), 'admin panel shows the shared-sounds controls when a url is configured');
await admin.evaluate(async ([slot, b64]) => { const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); await window.__gySoundAdmin.addFiles(slot, [new File([bin], 'bang.m4a', { type: 'audio/mp4' })]); }, [slot, m4a]);
ok(writes.n === 0, 'with no secret saved, an upload stays on this device (0 server writes)');
// 2. wrong secret refused, right secret accepted through the UI
await admin.fill('#sa-shared-secret', 'not-the-secret'); await admin.evaluate(() => document.getElementById('sa-shared-save').click()); await sleep(600);
ok((await admin.evaluate(() => document.getElementById('sa-msg').textContent)).includes('Wrong admin secret'), 'a wrong secret is rejected');
ok(await admin.evaluate(() => !localStorage.getItem('gy-shared-secret')), 'a rejected secret is not kept');
await admin.fill('#sa-shared-secret', SECRET); await admin.evaluate(() => document.getElementById('sa-shared-save').click()); await sleep(600);
ok(await admin.evaluate(() => !!localStorage.getItem('gy-shared-secret')), 'the right secret is kept on this device only');
// 3. publish everything already uploaded, then upload one more (goes straight out)
await admin.evaluate(() => document.getElementById('sa-shared-publish').click()); await sleep(1500);
let man = await (await fetch(`http://127.0.0.1:${WPORT}/manifest`)).json();
ok(man.files.some(f => f.slot === slot), 'published upload is in the public manifest ' + JSON.stringify(man.files.map(f => f.slot + '/' + f.name)));
const w0 = writes.n;
// 4. a different, brand-new player gets the shared sound and plays it
const guest = await player(false);
await guest.waitForFunction(s => window.__gyAU.hasCustom(s), slot, { timeout: 15000 }).catch(() => {});
ok(await guest.evaluate(s => window.__gyAU.isSharedSlot(s), slot), 'a fresh player has the shared sound for ' + slot);
ok(writes.n === w0, 'a player joining writes nothing to the server');
await guest.evaluate(() => window.__gyStart('keno', 9)); await sleep(2000);
const gw = await guest.evaluate(() => { const p = window.__gy.sim().world.players[window.__gy.me()]; return p.weapons[p.cur].id; });
ok(gw === wid, 'same starting gun');
let L = await fire(guest);
ok(L.includes(slot + ':upload'), 'the fresh player fires the shared sound ' + [...new Set(L)].join(','));
// 5. the guest\'s own upload wins over shared
// (non-admin has no panel; use the store directly)
await guest.evaluate(async ([slot, b64]) => {
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;
  await new Promise((res, rej) => { const r = indexedDB.open('gy-sounds', 1); r.onupgradeneeded = () => { r.result.createObjectStore('files', { keyPath: 'id' }).createIndex('slot', 'slot'); }; r.onsuccess = () => { const t = r.result.transaction('files', 'readwrite'); t.objectStore('files').put({ id: slot + ':local', slot, name: slot + '_01.m4a', orig: 'mine.m4a', type: 'audio/mp4', size: bin.byteLength, at: Date.now(), data: bin }); t.oncomplete = res; t.onerror = rej; }; });
  await window.__gyAU.reloadCustomSounds();
}, [slot, m4a]);
ok(await guest.evaluate(s => !window.__gyAU.isSharedSlot(s), slot), 'a local upload outranks the shared sound on that device');
// 6. admin removes everything: the guest falls back to the built-in sound after a sync
await admin.evaluate(() => { window.confirm = () => true; window.__gyNoConfirm = true; document.getElementById("sa-shared-wipe").click(); }); await sleep(1200);
man = await (await fetch(`http://127.0.0.1:${WPORT}/manifest`)).json();
ok(man.files.length === 0, 'removing shared sounds empties the public manifest');
const g2 = await player(false); await sleep(1500);
ok(await g2.evaluate(s => !window.__gyAU.hasCustom(s), slot), 'a new player is back on the built-in sound');
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await browser.close(); wsrv.close(); console.log(fails.length ? 'SHARED SOUNDS: FAIL' : 'SHARED SOUNDS: ALL PASS'); process.exit(fails.length ? 1 : 0);
