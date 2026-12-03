// Drives the real sim actions (door, wall-buy, perk, mystery box spin/ready/teddy, Pack-a-Punch) and screenshots the particle cues.
// Run after `npx vite build`: node tools/fx-shots.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4192, URL0 = `http://127.0.0.1:${PORT}/`;
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
await page.goto(URL0); await page.waitForFunction('window.__gyReady === true');
await page.evaluate(() => window.__gyStart('keno', 5)); await sleep(2500);
await page.evaluate(() => { const w = window.__gy.sim().world; w.roundState = 'break'; w.breakT = 9999; w.zombies.length = 0; w.players[0].inv = 9999; w.players[0].points = 999999; window.__gy.scene.applyZoom('normal'); });
const at = (kind, i = 0) => page.evaluate(([kind, i]) => { const sim = window.__gy.sim(), st = sim.level.stations.filter(s => s.kind === kind)[i]; if (!st) return null; const p = sim.world.players[0]; p.f = st.f; p.x = st.x + 30; p.y = st.y; const s = window.__gy.scene; s.prev.clear(); return { id: st.id, ref: st.ref, cost: st.cost }; }, [kind, i]);
const count = () => page.evaluate(() => ({ parts: window.__gy.scene.parts.length, rings: window.__gy.scene.rings.length, shapes: [...new Set(window.__gy.scene.parts.map(p => p.shape || 'sq'))].join(',') }));
const act = (pr) => page.evaluate(pr => { const sim = window.__gy.sim(); sim.doAction(sim.world.players[0], { can: true, ...pr }); window.__gy.scene.handleEvents(sim.world.events.splice(0)); }, pr);
// door
await page.evaluate(() => { const sim = window.__gy.sim(), d = sim.level.doors[0], p = sim.world.players[0]; p.f = d.f; p.x = d.cx + 40; p.y = d.cy; window.__gy.scene.prev.clear(); });
await sleep(400);
await act({ kind: 'door', ref: 0, cost: 0 }); await sleep(250);
let c = await count(); ok(c.parts > 20 && /puff/.test(c.shapes) && /chip/.test(c.shapes), 'door opening throws dust puffs + debris chips ' + JSON.stringify(c));
await page.screenshot({ path: 'qa/fx-door-dust.png' });
// wall buy
const g = await at('gun'); if (g) { await sleep(500); await act({ kind: 'gun', ref: g.id, cost: 0 }); await sleep(150); c = await count(); ok(c.rings > 0 && /star/.test(c.shapes), 'wall-buy puffs chalk dust, sparkles and a ring ' + JSON.stringify(c)); await page.screenshot({ path: 'qa/fx-wallbuy.png' }); }
// perk
const pk = await at('perk'); if (pk) { await sleep(600); await act({ kind: 'perk', ref: pk.id, cost: 0 }); await sleep(150); c = await count(); ok(c.rings >= 2, 'perk buy rings + sparkles ' + JSON.stringify(c)); await page.screenshot({ path: 'qa/fx-perk.png' }); }
// box: spin, ready, teddy
const bx = await at('crate'); ok(!!bx, 'a mystery box exists');
await sleep(600);
await act({ kind: 'crate', ref: bx.id, cost: 0 }); await sleep(250);
c = await count(); ok(c.rings > 0 && /star/.test(c.shapes), 'box spin sparkles + ring ' + JSON.stringify(c));
await page.screenshot({ path: 'qa/fx-box-spin.png' });
await page.evaluate(() => { const w = window.__gy.sim().world; w.crate.t = 0.01; w.crate.weapon = 'm1911'; });
await page.waitForFunction(() => window.__gy.sim().world.crate.state === 'ready' || window.__gy.sim().world.crate.state === 'flee', null, { timeout: 8000 }).catch(() => {});
await sleep(300); await page.screenshot({ path: 'qa/fx-box-ready.png' });
// force the teddy through the real event path
await page.evaluate(() => { const sc = window.__gy.scene; sc.handleEvents([{ type: 'crate', s: 'teddy' }]); });
await sleep(250); c = await count(); ok(/puff/.test(c.shapes), 'teddy puff of smoke ' + JSON.stringify(c));
await page.screenshot({ path: 'qa/fx-box-teddy.png' });
// pack a punch
const pap = await at('bench'); if (pap) { await sleep(600); await act({ kind: 'bench', ref: pap.id, cost: 0 }); await sleep(500); c = await count(); ok(c.rings > 0, 'PaP start rings + purple sparks ' + JSON.stringify(c)); await page.screenshot({ path: 'qa/fx-pap-start.png' });
  await page.evaluate(() => { const p = window.__gy.sim().world.players[0]; p.weapons[p.cur].upT = 0.02; }); await sleep(400); await page.screenshot({ path: 'qa/fx-pap-done.png' }); }
// no runaway: particle cap
await page.evaluate(() => { const s = window.__gy.scene; for (let i = 0; i < 80; i++) s.doorFx(500, 500, 0); }); await sleep(100);
ok((await count()).parts <= 800, 'particle count stays bounded');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
await browser.close();
console.log(fails.length ? `FX: ${fails.length} FAILED` : 'FX: ALL PASS'); process.exit(fails.length ? 1 : 0);
