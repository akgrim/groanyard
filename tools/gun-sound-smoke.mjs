// Upload a gun sound through the admin UI, then fire / reload / click in a running match and confirm the custom buffer played.
// Run after `npx vite build`: node tools/gun-sound-smoke.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
if (!existsSync('/tmp/gs/tone.wav')) { mkdirSync('/tmp/gs', { recursive: true }); for (const e of ['m4a -c:a aac', 'wav']) execSync(`ffmpeg -y -loglevel error -f lavfi -i sine=frequency=440:duration=0.4 ${e.includes(' ') ? e : ''} /tmp/gs/tone.${e.split(' ')[0]}`); }
const PORT = 4196, URL0 = `http://127.0.0.1:${PORT}/`;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })).newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
const m4a = readFileSync('/tmp/gs/tone.m4a').toString('base64'), wav = readFileSync('/tmp/gs/tone.wav').toString('base64');
await page.goto(URL0); await page.waitForFunction('window.__gyReady === true'); await sleep(800);
await page.evaluate(() => document.getElementById('m-account').click()); await page.fill('#ac-name', 'Admin'); await page.fill('#ac-pin', '7315');
await page.evaluate(() => document.getElementById('ac-signin').click()); await sleep(1500);
// start a match FIRST, then upload mid-match through the admin UI
await page.evaluate(() => window.__gyStart('keno', 7)); await sleep(2500);
const log = () => page.evaluate(() => window.__gyAU.playLog.map(x => x.slot + ':' + x.from));
const up = async (slot, b64, name, type) => page.evaluate(async ([slot, b64, name, type]) => {
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  await window.__gySoundAdmin.addFiles(slot, [new File([bin], name, { type })]);
  return window.__gyAU.hasCustom(slot);
}, [slot, b64, name, type]);
const wid = await page.evaluate(() => { const s = window.__gy.sim(), p = s.world.players[window.__gy.me()]; return p.weapons[p.cur].id; });
console.log('equipped gun', wid);
await page.evaluate(() => { const sc = window.__gy.scene, o = sc.input2.sample; sc.input2.sample = function (...a) { return { ...o.apply(this, a), fire: window.__hold ? 1 : 0, reload: window.__rl ? 1 : 0 }; }; window.__hold = true; });
await sleep(1500); await page.evaluate(() => { window.__hold = false; });
{ const L0 = await log(), st = await page.evaluate(() => ({ ...window.__gyAU.shotStats }));
  ok(L0.includes(`gun_${wid}_fire:builtin`), 'before any upload the shipped default gunshot plays ' + [...new Set(L0)].join(','));
  ok(st.faded > 0 && st.started > 3, 'rapid fire fades the previous shot of the same gun ' + JSON.stringify(st)); }
await page.evaluate(() => { window.__gyAU.playLog.length = 0; });
ok(await up(`gun_${wid}_fire`, m4a, 'bang.m4a', 'audio/mp4'), 'm4a upload decodes and is live at once (no reload)');
ok(await up(`gun_${wid}_reload`, wav, 'rl.wav', 'audio/wav'), 'wav upload decodes and is live at once');
ok(await up(`gun_${wid}_empty`, wav, 'click.wav', 'audio/wav'), 'hammer click upload decodes');
// make the player hold fire for a while
await page.evaluate(() => { window.__hold = true; });
await sleep(1200); await page.evaluate(() => { window.__hold = false; });
let L = await log();
ok(L.includes(`gun_${wid}_fire:upload`), 'firing plays the uploaded fire sound ' + [...new Set(L)].join(','));
ok(!L.some(x => x.startsWith(`gun_${wid}_fire:`) && !x.endsWith(':upload')), 'no fire shot used a default after the upload');
// empty: drain mag, pull again => click, then reload
await page.evaluate(() => { const p = window.__gy.sim().world.players[window.__gy.me()], w = p.weapons[p.cur]; w.mag = 0; p.reloadT = 0; window.__gyAU.playLog.length = 0; window.__hold = true; });
await sleep(500); await page.evaluate(() => { window.__hold = false; });
await sleep(300); await page.evaluate(() => { window.__hold = true; }); await sleep(300); await page.evaluate(() => { window.__hold = false; });
L = await log();
ok(L.includes(`gun_${wid}_empty:upload`), 'hammer click plays the uploaded sound ' + [...new Set(L)].join(','));
ok(L.includes(`gun_${wid}_reload:upload`), 'reload plays the uploaded sound');
// Pack-a-Punched copy of the same gun uses the same slots
const pap = await page.evaluate(() => { const p = window.__gy.sim().world.players[window.__gy.me()], w = p.weapons[p.cur]; w.up = true; w.mag = 5; p.reloadT = 0; window.__gyAU.playLog.length = 0; window.__hold = true; return true; });
await sleep(500); await page.evaluate(() => { window.__hold = false; }); L = await log();
ok(L.includes(`gun_${wid}_fire:upload`), 'PaP version of the gun plays the upload too');
// the upload survives a page reload and plays in a fresh match
await page.reload(); await page.waitForFunction('window.__gyReady === true'); await sleep(1500);
await page.evaluate(() => window.__gyStart('keno', 8)); await sleep(2500);
ok(await page.evaluate(w => window.__gyAU.hasCustom('gun_' + w + '_fire'), wid), 'after a reload the upload is decoded again');
await page.evaluate(() => { const sc = window.__gy.scene, o = sc.input2.sample; sc.input2.sample = function (...a) { return { ...o.apply(this, a), fire: window.__hold ? 1 : 0 }; }; window.__gyAU.playLog.length = 0; window.__hold = true; });
await sleep(900); await page.evaluate(() => { window.__hold = false; }); L = await log();
ok(L.includes(`gun_${wid}_fire:upload`), 'fresh match after reload plays the upload ' + [...new Set(L)].join(','));
// reset: back to default immediately
await page.evaluate(async () => { window.confirm = () => true; document.querySelector('[data-slot="gun_' + window.__gy.sim().world.players[window.__gy.me()].weapons[0].id + '_fire"] [data-act=reset]')?.click(); await new Promise(r => setTimeout(r, 400)); });
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await browser.close(); console.log(fails.length ? 'GUN SOUNDS: FAIL' : 'GUN SOUNDS: ALL PASS'); process.exit(fails.length ? 1 : 0);
