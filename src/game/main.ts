/* Groanyard web edition: boot, title menu, map loading, saves, and the offline service worker. */
import Phaser from 'phaser';
import { BUILTIN_MAPS, GMap, buildLevel, parseMap, serializeMap, menuRoomMap } from '../sim';
import { installErrorNet } from './errors';
import { initVoiceUI } from './voiceUI';
import { GameScene, GameInit } from './GameScene';
import { fetchManifest, queueArt, finishArt, Manifest, art } from './assets';
import { makeFloorCanvases } from './floorArt';
import { initMenu, showPanel } from './menu';
import { initAccountUI, currentName, submitScore } from './accountUI';
import { initOnline, leave as leaveOnline, gameOver as onlineOver } from './online';
import type { NetInit } from './GameScene';
import * as AU from './audio';
import { initShared } from './sharedSounds';
import { EditorUI } from '../editor/ui';
import { EditorModel } from '../editor/model';
import { initUpdater, atMenu } from './updater';
import { showSplash } from './splash';
import { openLayoutEditor } from './layoutEditor';
import { applyLayout } from './touchLayout';
import { putSave, getSave, clearSave, describeSave, SavedGame } from './suspend';
import { snapshotWorld } from '../sim/saveState';
import type { World } from '../sim/types';
import { APP_VERSION, CREDIT, COPYRIGHT, DISCLAIMER, CONTENT_NOTE, PRIVACY } from './legal';

const $ = (id: string) => document.getElementById(id)!;
interface Save { voiceMute?: boolean; bestRound: number; bestScore: number; games: number; muted: boolean; quality: 'high' | 'low'; assist: boolean; autoShoot: boolean; gore: boolean; zoom: 'in' | 'normal' | 'out' }
const save: Save = { bestRound: 0, bestScore: 0, games: 0, muted: false, quality: 'high', assist: true, autoShoot: true, gore: true, zoom: 'in', ...safeJSON(localStorage.getItem('groanyard_web_save')) };
if (save.gore == null) save.gore = true;
if (save.zoom !== 'in' && save.zoom !== 'normal' && save.zoom !== 'out') save.zoom = 'in';
function safeJSON(s: string | null) { try { return s ? JSON.parse(s) : {}; } catch { return {}; } }
function persist() { try { localStorage.setItem('groanyard_web_save', JSON.stringify(save)); } catch { /* private mode */ } }

let manifest: Manifest = { version: 1, sprites: {}, images: {}, floorArt: {} };
let lastStart: { map: GMap; mapId: string; fromEditor: boolean } | null = null;
let onlineGame = false, gameStartAt = 0, gamePlayers = 1;
let editor: EditorUI | null = null;

class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }
  preload() { queueArt(this, manifest); this.load.on('loaderror', (f: any) => console.info('[art] using placeholder for', f.key)); }
  create() { finishArt(this); ready(); }
}

function show(id: string | null, panel: Parameters<typeof showPanel>[0] = 'main') {
  for (const s of ['scr-title', 'scr-how', 'scr-pause', 'scr-over']) $(s).classList.toggle('hidden', s !== id);
  if (id === 'scr-title') { atMenu(); showPanel(panel); startMenuRoom(); }
}
/** The title screen's room is a real level (sim/menuRoom.ts) running in the game scene. */
let menuToken = 0;
function menuRunning() { const sc = game.scene.getScene('game') as GameScene | null; return !!(sc && sc.menu && game.scene.isActive('game')); }
async function startMenuRoom() {
  if (!(window as any).__gyReady || menuRunning()) return;
  const tok = ++menuToken;
  try {
    const level = buildLevel(menuRoomMap());
    const floors = await makeFloorCanvases(level);
    if (tok !== menuToken || $('scr-title').classList.contains('hidden')) return;
    if (game.scene.isActive('game')) game.scene.stop('game');
    const init: GameInit = { menu: true, level, floors, seed: 1, mapId: 'menu', settings: { quality: save.quality, assist: false, autoShoot: false, gore: true, zoom: save.zoom } };
    game.scene.start('game', init);
  } catch (e) { (window as any).__gyReportError?.(e, 'frame'); }
}
// ---------- Save and Quit (solo) ----------
function mapNameOf(s: SavedGame) { return s.map?.name || BUILTIN_MAPS.find(m => m.id === s.mapId)?.make().name || s.mapId; }
function syncContinue() {
  const b = document.getElementById('m-continue'); if (!b) return;
  const s = getSave('solo');
  b.classList.toggle('hidden', !s);
  if (s) b.innerHTML = `Continue<small>${describeSave(s, mapNameOf(s))}</small>`;
}
function saveAndQuit() {
  const sc = game.scene.getScene('game') as GameScene | null;
  if (!sc || sc.menu || sc.over || !lastStart) return;
  if (onlineGame) { hostSaveAndQuit(); return; }
  const w = snapshotWorld(sc.sim);
  const builtin = BUILTIN_MAPS.some(m => m.id === lastStart!.mapId);
  const ok = putSave({ format: 1, kind: 'solo', app: APP_VERSION, savedAt: Date.now(), mapId: lastStart.mapId, map: builtin ? undefined : lastStart.map, seed: w.seed, round: w.round, world: w });
  AU.stopEggSong(); game.scene.stop('game'); updateTitle(); show('scr-title');
  if (!ok) { $('t-err').textContent = 'Could not save on this device (storage full or private mode).'; }
}
function continueSolo() {
  const s = getSave('solo'); if (!s) return;
  const m = s.map || BUILTIN_MAPS.find(x => x.id === s.mapId)?.make();
  if (!m) { clearSave('solo'); syncContinue(); return fail('That saved map is no longer in the game.'); }
  clearSave('solo'); // a save is used up when you continue it
  start(m, s.mapId, s.seed, false, undefined, s.world);
}
let hostSaveAndQuit = () => {};
function updateTitle() {
  syncContinue();
  $('t-best').textContent = save.bestRound ? `Best: round ${save.bestRound} · ${save.bestScore.toLocaleString()} pts` : 'Survive as many rounds as you can.';
  $('t-sound').textContent = 'Sound: ' + (save.muted ? 'off' : 'on');
  $('t-quality').textContent = 'Lighting: ' + save.quality;
  const goreEl = $('t-gore'); if (goreEl) goreEl.textContent = 'Gore: ' + (save.gore !== false ? 'on' : 'off');
  const goreP = $('p-gore'); if (goreP) goreP.textContent = 'Gore: ' + (save.gore !== false ? 'on' : 'off');
  syncZoom();
  syncAuto();
  syncSongBtn();
}
function syncAuto() {
  const on = !!save.autoShoot, label = 'Auto-shoot: ' + (on ? 'on' : 'off');
  for (const id of ['t-autoshoot', 'p-autoshoot', 'h-autoshoot', 't-auto']) {
    const el = $(id); if (!el) continue;
    if (id === 'h-autoshoot' || id === 't-auto') el.textContent = 'AUTO';
    else el.textContent = label;
    el.classList.toggle('on', on);
    el.classList.toggle('down', on && id === 't-auto');
  }
  const sc = game.scene.getScene('game') as GameScene;
  if (sc && sc.input2) sc.input2.autoShoot = on;
}
function toggleAuto() { save.autoShoot = !save.autoShoot; persist(); syncAuto(); }
function toggleGore() { save.gore = save.gore === false; persist(); updateTitle(); const sc = game.scene.getScene('game') as GameScene; if (sc) sc.gore = save.gore !== false; }
function zoomLabel(z: Save['zoom']) { return z === 'in' ? 'Zoomed in' : z === 'out' ? 'Zoomed out' : 'Normal'; }
function syncZoom() {
  const label = 'Zoom: ' + (save.zoom === 'in' ? 'in' : save.zoom === 'out' ? 'out' : 'normal');
  for (const id of ['t-zoom', 'p-zoom']) { const el = $(id); if (el) el.textContent = label; }
}
function cycleZoom() {
  save.zoom = save.zoom === 'in' ? 'normal' : save.zoom === 'normal' ? 'out' : 'in';
  persist(); updateTitle();
  const sc = game.scene.getScene('game') as GameScene;
  if (sc && sc.applyZoom) sc.applyZoom(save.zoom);
}
function syncSongBtn() {
  const b = $('p-song'); if (!b) return;
  const on = AU.isEggSongPlaying();
  b.classList.toggle('hidden', !on);
  b.textContent = 'Stop easter-egg song';
}


const game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'game', backgroundColor: '#0d1210',
  scale: { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight },
  render: { antialias: true, powerPreference: 'high-performance' },
  input: { mouse: { preventDefaultWheel: false }, touch: { capture: false } },
  scene: []
});

/** Rotation / resize: phones report the new size late (and sometimes one event behind), so re-check a few times. */
function syncSize() {
  const sc = game.scale, w = innerWidth, h = innerHeight;
  sc.refresh(); if (sc.width !== w || sc.height !== h) sc.resize(w, h);
}
const queueSync = () => { for (const t of [0, 60, 200, 500, 1000]) setTimeout(syncSize, t); };
addEventListener('resize', queueSync); addEventListener('orientationchange', queueSync); window.visualViewport?.addEventListener('resize', queueSync);

async function boot() {
  manifest = await fetchManifest();
  AU.loadSounds().catch(() => {}); AU.loadTearSounds().catch(() => {}); AU.loadShippedSounds().catch(() => {}); AU.reloadCustomSounds().catch(() => {}); initShared().catch(() => {});
  game.scene.add('boot', BootScene, true);
  game.scene.add('game', GameScene, false);
}
function ready() {
  const list = $('t-maps'); list.textContent = '';
  for (const m of BUILTIN_MAPS) {
    const b = document.createElement('button'); b.className = 'mapbtn';
    const made = m.make();
    b.innerHTML = `Play <b>${made.name}</b><small>${m.blurb}</small>`;
    b.onclick = () => start(m.make(), m.id);
    list.appendChild(b);
  }
  (window as any).__gyReady = true;
  updateTitle(); show('scr-title');
  if (/[?&]editor/.test(location.search)) openEditor();
  (window as any).__gyStart = (id: string, seed?: number) => { const m = BUILTIN_MAPS.find(x => x.id === id) || BUILTIN_MAPS[0]; return start(m.make(), m.id, seed); };
}

async function start(map: GMap, mapId: string, seed?: number, fromEditor = false, net?: NetInit, resume?: World) {
  menuToken++; // a pending title room must not replace this game
  AU.initAudio(); AU.setMuted(save.muted);
  $('t-err').classList.add('hidden');
  let level;
  try { level = buildLevel(map); } catch (e) { return fail('That map could not be loaded: ' + (e as Error).message); }
  const extra = level.floors.map((_, i) => (art.real.has(`floor:${mapId}/${i}`) ? `assets/${manifest.floorArt[`${mapId}/${i}`]}` : null));
  const floors = await makeFloorCanvases(level, extra);
  lastStart = { map, mapId, fromEditor };
  for (const id of ['p-editor', 'o-editor', 'h-edit']) $(id).classList.toggle('hidden', !fromEditor);
  onlineGame = !!net; gameStartAt = Date.now(); gamePlayers = net ? net.n : 1;
  $('o-again').classList.toggle('hidden', onlineGame);
  $('p-savequit').classList.toggle('hidden', fromEditor || (!!net && net.role !== 'host'));
  const pr = $('p-room'); pr.classList.toggle('hidden', !net); pr.textContent = net ? `ROOM ${net.code} · online games keep running while paused` : '';
  const init: GameInit = { net, resume, level, floors, seed: seed ?? ((Math.random() * 0x7fffffff) | 0), mapId, settings: { quality: save.quality, assist: save.assist, autoShoot: save.autoShoot, gore: save.gore !== false, zoom: save.zoom } };
  AU.stopEggSong();
  show(null);
  if (game.scene.isActive('game')) game.scene.stop('game');
  game.scene.start('game', init);
  const sc = game.scene.getScene('game') as GameScene;
  sc.onGameOver = r => {
    if (onlineGame) { onlineOver(); setTimeout(() => leaveOnline(), 4000); }
    save.games++; const best = r.round > save.bestRound; if (best) save.bestRound = r.round; if (r.score > save.bestScore) save.bestScore = r.score; persist();
    $('o-round').textContent = String(r.round); $('o-rword').textContent = r.round === 1 ? 'round' : 'rounds';
    $('o-score').textContent = r.score.toLocaleString(); $('o-kills').textContent = String(r.kills);
    const secs = Math.round((Date.now() - gameStartAt) / 1000); $('o-time').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    $('o-map').textContent = lastStart?.map.name || '—'; $('o-save').textContent = '';
    $('o-best').textContent = best ? 'New best round!' : 'Best round: ' + save.bestRound;
    const mapId = lastStart?.mapId || 'custom';
    if (BUILTIN_MAPS.some(m => m.id === mapId) && !lastStart?.fromEditor) {
      submitScore({ map: mapId, round: r.round, kills: r.kills, points: r.score, players: gamePlayers, secs: Math.round((Date.now() - gameStartAt) / 1000) })
        .then(s => { $('o-save').textContent = s || 'Score not saved (this run looked off to the anti-cheat check).'; });
    }
    $('scr-over').classList.remove('ready'); show('scr-over');
    setTimeout(() => $('scr-over').classList.add('ready'), 1700); // no accidental taps while it fades in
  };
  sc.onPause = () => show('scr-pause');
}
function fail(msg: string) { $('t-err').textContent = msg; $('t-err').classList.remove('hidden'); show('scr-title', 'play'); }

// ---------- menu wiring ----------
initMenu();
$('t-how').onclick = () => show('scr-how');
$('how-back').onclick = () => show('scr-title');
$('t-sound').onclick = () => { save.muted = !save.muted; AU.setMuted(save.muted); persist(); updateTitle(); };
$('t-quality').onclick = () => { save.quality = save.quality === 'high' ? 'low' : 'high'; persist(); updateTitle(); };
$('t-autoshoot').onclick = toggleAuto;
const tg = $('t-gore'); if (tg) tg.onclick = toggleGore;
const pg = $('p-gore'); if (pg) pg.onclick = toggleGore;
const tz = $('t-zoom'); if (tz) tz.onclick = cycleZoom;
const pz = $('p-zoom'); if (pz) pz.onclick = cycleZoom;
$('p-autoshoot').onclick = toggleAuto;
$('h-autoshoot').onclick = toggleAuto;
const ta = $('t-auto'); if (ta) ta.onclick = toggleAuto;
$('t-file').addEventListener('change', async e => {
  const input = e.target as HTMLInputElement, file = input.files && input.files[0]; input.value = '';
  if (!file) return;
  if (file.size > 40 * 1024 * 1024) return fail('That file is too big for a map (over 40 MB).');
  try { const map = parseMap(await file.text()); start(map, 'custom'); } catch (err) { fail((err as Error).message || 'That is not a Groanyard map file.'); }
});
$('h-pause').onclick = () => { const sc = game.scene.getScene('game') as GameScene; if (sc && !sc.over) sc.setPaused(true); };
$('h-wimg').addEventListener('pointerdown', e => { e.stopPropagation(); const sc = game.scene.getScene('game') as GameScene; if (sc && !sc.over && !sc.menu && (sc as any).input2) (sc as any).input2.latch.swap = true; });
$('p-resume').onclick = () => { const sc = game.scene.getScene('game') as GameScene; show(null); sc.setPaused(false); };
$('p-savequit').onclick = saveAndQuit;
$('t-layout').onclick = () => openLayoutEditor();
$('p-layout').onclick = () => openLayoutEditor();
applyLayout(); addEventListener('resize', () => applyLayout()); addEventListener('orientationchange', () => setTimeout(applyLayout, 200));
(window as any).__gyOpenLayout = openLayoutEditor;
$('m-continue').onclick = continueSolo;
(window as any).__gySave = { saveAndQuit, continueSolo, getSave, clearSave };
$('p-quit').onclick = () => { if (onlineGame) { leaveOnline(); onlineGame = false; } AU.stopEggSong(); game.scene.stop('game'); updateTitle(); show('scr-title'); };
$('o-again').onclick = () => { if (lastStart) start(lastStart.map, lastStart.mapId, undefined, lastStart.fromEditor); };
$('o-title').onclick = () => { if (onlineGame) { leaveOnline(); onlineGame = false; } AU.stopEggSong(); game.scene.stop('game'); updateTitle(); show('scr-title'); };
document.addEventListener('visibilitychange', () => { const sc = game.scene.isActive('game') ? (game.scene.getScene('game') as GameScene) : null; if (document.hidden && sc && !sc.menu && !sc.over && !sc.paused) sc.setPaused(true); });

// ---------- error net: log everything, and if the game is wrecked, get back to a working menu ----------
installErrorNet(() => {
  try { if (onlineGame) { leaveOnline(); onlineGame = false; } } catch { /* already gone */ }
  try { AU.stopEggSong(); } catch { /* audio is optional */ }
  try { if (game.scene.isActive('game')) game.scene.stop('game'); } catch { /* half-built scene */ }
  updateTitle(); show('scr-title');
});

// ---------- online co-op ----------
initAccountUI();
initVoiceUI({ muted: () => !!save.voiceMute, setMuted: m => { save.voiceMute = m; persist(); } });
initOnline({
  name: currentName,
  startGame: (mapId, seed, net) => { const m = BUILTIN_MAPS.find(x => x.id === mapId) || BUILTIN_MAPS[0]; start(m.make(), m.id, seed, false, net); },
  ended: why => {
    onlineGame = false; AU.stopEggSong();
    if (game.scene.isActive('game')) game.scene.stop('game');
    updateTitle(); show('scr-title', 'online');
    const s = $('on-status'); s.textContent = why; s.classList.add('err');
  },
  peerLeft: (seat, name) => {
    const sc = game.scene.isActive('game') ? (game.scene.getScene('game') as GameScene) : null;
    if (!sc || !sc.net || sc.net.role !== 'host') return;
    const pi = sc.net.host!.order().indexOf(seat);
    const pl = pi >= 0 ? sc.sim.world.players[pi] : null;
    if (pl) { pl.out = true; pl.downed = false; }
    sc.hud.banner(`${name} left`, 'The game goes on', '#ffd76a');
  }
});

// ---------- map editor ----------
function getEditor(): EditorUI {
  if (!editor) {
    editor = new EditorUI($('editor'));
    editor.onExit = () => { editor!.close(); updateTitle(); show('scr-title'); };
    editor.onPlaytest = map => { editor!.close(); start(map, 'custom', undefined, true); };
  }
  return editor;
}
function openEditor() { if (game.scene.isActive('game')) game.scene.stop('game'); show(null); getEditor().open(); }
$('t-editor').onclick = openEditor;
for (const id of ['p-editor', 'o-editor', 'h-edit']) $(id).onclick = openEditor;
(window as any).__gyEditor = openEditor;
(window as any).__gyEditMap = (id: string) => {
  const found = BUILTIN_MAPS.find(x => x.id === id) || BUILTIN_MAPS[0];
  show(null);
  const ed = getEditor();
  ed.attach(EditorModel.fromJSON(serializeMap(found.make())));
  ed.open();
  return ed;
};


// ---------- offline (installable web app) ----------
if (import.meta.env.PROD) initUpdater(() => { const sc = game.scene.isActive('game') ? (game.scene.getScene('game') as GameScene) : null; return !!(sc && !sc.menu && !sc.over); });

// ---------- Legal / About (Settings) ----------
{
  const body = $('legal-body'); body.textContent = '';
  for (const t of [`Groanyard v${APP_VERSION}`, CREDIT, COPYRIGHT, DISCLAIMER, CONTENT_NOTE, PRIVACY]) { const p = document.createElement('p'); p.textContent = t; body.appendChild(p); }
  $('t-legal').onclick = () => showPanel('legal');
  $('legal-back').onclick = () => showPanel('settings');
}

showSplash();
boot();
