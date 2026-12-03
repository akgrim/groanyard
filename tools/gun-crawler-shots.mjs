// QA screenshots: HUD gun pictures (normal + Pack-a-Punch), held guns at several aim angles, and both crawler types.
// Run after `npx vite build`: node tools/gun-crawler-shots.mjs   -> qa/hud-guns.png, qa/held-guns.png, qa/crawlers.png (needs python3 + Pillow)
import { chromium } from 'playwright-core';
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
const PORT = 4199, URL0 = `http://127.0.0.1:${PORT}/`;
mkdirSync('qa', { recursive: true }); rmSync('/tmp/gcs', { recursive: true, force: true }); mkdirSync('/tmp/gcs', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto(URL0); await page.waitForFunction('window.__gyReady === true'); await sleep(1200);
await page.evaluate(() => window.__gyStart('keno', 3)); await sleep(2500);
await page.evaluate(() => {
  const g = window.__gy, w = g.sim().world, p = w.players[0]; w.roundState = 'break'; w.breakT = 99999; w.zombies.length = 0; p.inv = 99999;
  const sc = g.scene, o = sc.input2.sample; sc.input2.sample = function (...a) { const r = o.apply(this, a); return { ...r, mx: 0, my: 0, fire: false, aim: Math.round((window.__aim ?? 0) * 1000) }; };
});
const setGun = (id, up) => page.evaluate(([id, up]) => { const p = window.__gy.sim().world.players[0]; p.weapons[0] = { id, mag: 20, res: 100, up, upT: 0 }; p.cur = 0; }, [id, up]);
let n = 0;
for (const id of ['m1911', 'python', 'mp5k', 'm14', 'spas12', 'hk21', 'l96a1', 'china_lake', 'raygum', 'wunderwaffle']) for (const up of [false, true]) { await setGun(id, up); await sleep(350); await page.screenshot({ path: `/tmp/gcs/hud-${String(n++).padStart(2, '0')}.png`, clip: { x: 0, y: 0, width: 844, height: 56 } }); }
n = 0;
for (const [id, up] of [['m1911', false], ['m14', false], ['m14', true], ['mp5k', false], ['spas12', false], ['wunderwaffle', true]]) for (const ang of [0, -Math.PI / 2, Math.PI, Math.PI * 0.75]) {
  await setGun(id, up); await page.evaluate(a => { window.__aim = a; }, ang); await sleep(450);
  await page.screenshot({ path: `/tmp/gcs/held-${String(n++).padStart(2, '0')}.png`, clip: { x: 422 - 60, y: 195 - 45, width: 120, height: 90 } });
}
const info = await page.evaluate(() => { const g = window.__gy.scene; return { held: g.heldGuns[0].texture.key, vis: g.heldGuns[0].visible, flip: g.heldGuns[0].flipY }; });
ok(/^gs:/.test(info.held) && info.vis, 'the held gun uses the per-gun sheet texture ' + JSON.stringify(info));
await page.evaluate(() => { window.__aim = 0; const g = window.__gy, s = g.sim(), w = s.world, p = w.players[0]; p.weapons[0] = { id: 'm1911', mag: 8, res: 80, up: false, upT: 0 }; p.cur = 0;
  const mk = (type, dx, dy, ang, legless) => { const z = s.spawnZombie(type); z.state = 'in'; z.f = p.f; z.x = p.x + dx; z.y = p.y + dy; z.ang = ang; z.speed = 0; z.hp = z.maxhp = 99999; if (legless) s.makeCrawler(z); return z; };
  window.__zs = [mk('gremlin', 70, -40, Math.PI, false), mk('gremlin', 70, 40, Math.PI * 0.9, false), mk('walker', -80, -40, 0, true), mk('walker', -80, 40, 0.3, true)];
  setInterval(() => { for (const z of window.__zs) { z.vx = z.vy = 0; z.jitterT = 0; } }, 20); });
n = 0; for (let i = 0; i < 4; i++) { await sleep(180); await page.screenshot({ path: `/tmp/gcs/crawl-${n++}.png`, clip: { x: 422 - 150, y: 195 - 90, width: 300, height: 180 } }); }
const kinds = await page.evaluate(() => window.__zs.map(z => ({ t: z.type, crawling: z.crawling, legs: z.hasLegs })));
ok(kinds[0].t === 'gremlin' && kinds[2].crawling && !kinds[2].legs, 'both crawler types on screen ' + JSON.stringify(kinds));
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await browser.close();
execSync(`python3 - <<'PY'
from PIL import Image
import glob
def sheet(files, cols, out, scale=1.0, gap=4, bg=(18,20,22)):
    ims=[Image.open(f).convert('RGB') for f in files]
    ims=[i.resize((int(i.width*scale),int(i.height*scale))) for i in ims]
    w=max(i.width for i in ims); h=max(i.height for i in ims); rows=(len(ims)+cols-1)//cols
    S=Image.new('RGB',(cols*(w+gap)+gap,rows*(h+gap)+gap),bg)
    for k,i in enumerate(ims): S.paste(i,(gap+(k%cols)*(w+gap),gap+(k//cols)*(h+gap)))
    S.save(out)
sheet(sorted(glob.glob('/tmp/gcs/hud-*.png')),2,'qa/hud-guns.png',0.5)
sheet(sorted(glob.glob('/tmp/gcs/held-*.png')),4,'qa/held-guns.png',1.0)
sheet(sorted(glob.glob('/tmp/gcs/crawl-*.png')),2,'qa/crawlers.png',1.0)
PY`);
console.log(fails.length ? 'SHOTS: FAIL' : 'SHOTS: written qa/hud-guns.png qa/held-guns.png qa/crawlers.png'); process.exit(fails.length ? 1 : 0);
