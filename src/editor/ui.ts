/* Map editor UI (plain placeholder styling). Draws on its own 2D canvas; all edits go through EditorModel. */
import { CELL as C, WEAPONS, PERKS, CODE, Dir, GMap, parseMap, DIRV, PRESET_GUNS, GUN_GROUPS, blankGun, gunIdFromName, parseGun, defaultBox, BOX_NAME, PAP_NAME, CRATE_COST, STARTER_TEXTURES, TEX, SUB, subI, BRUSH } from '../sim';
import { EditorModel, PAINT_CODES, PaintCode, LABEL, OBJ_TYPES, ObjType, CLASSES, legendOf, hexRgb, newMap, bbox } from './model';
import { saveAutosave, loadAutosave } from './store';
import { swapLayer, EdLayer } from './layers';
import { fileToDataURL, putStored } from './texdb';
import { gridSlices, manualRect, canvasToImage } from './crop';
import { objBox } from '../sim/map';
import { PROP_DEFS, PROP_GROUPS, PROP_IDS, propCoverOf, propSize , propDims } from '../sim/props';
import { TURRET_COST } from '../sim/traps';
import { faceOf, propArtRot } from '../sim/props';
import { EXPAND_DIRS, ExpandDir, chunkOf } from '../sim/expand';
const EXPAND_NAME: Record<string, string> = { n: 'north', s: 'south', e: 'east', w: 'west', ne: 'north-east', nw: 'north-west', se: 'south-east', sw: 'south-west' };
const EXPAND_ARROW: Record<string, string> = { n: '↑', s: '↓', e: '→', w: '←', ne: '↗', nw: '↖', se: '↘', sw: '↙' };
import { renderPropArt, PROP_ART_KINDS } from '../game/propArt';
import { defaultEgg, EGG_NAME } from '../sim/egg';
import { defaultPower, CONSEQUENCE_LABEL, PowerConsequence } from '../sim/power';

type Tool = 'select' | 'paint' | 'place' | 'pan';
type PsTool = 'pan' | 'select' | 'brush' | 'eraser' | 'fill' | 'rect' | 'eyedrop' | 'stamp';
type LayerId = 'walls' | 'textures' | 'spawns' | 'machines' | 'props';
const LAYERS: [LayerId, string][] = [['walls', 'Walls & zones'], ['textures', 'Textures'], ['spawns', 'Spawns'], ['machines', 'Machines'], ['props', 'Props']];
/** left toolbar: [tool, label, icon, shortcut] */
const PS_TOOLS: [PsTool, string, string, string][] = [['pan', 'Pan', '✋', 'H'], ['select', 'Select', '➤', 'V'], ['brush', 'Brush', '✎', 'B'], ['eraser', 'Eraser', '⌫', 'E'], ['fill', 'Fill', '◧', 'G'], ['rect', 'Rect', '▭', 'M'], ['eyedrop', 'Pick', '⊙', 'I'], ['stamp', 'Place', '⊕', 'S']];
const PS_KEYS: Record<string, PsTool> = { h: 'pan', v: 'select', b: 'brush', e: 'eraser', g: 'fill', m: 'rect', i: 'eyedrop', s: 'stamp' };
const MACHINES: [string, string][] = [['gun', 'Wall gun'], ['perk', 'Perk machine'], ['bench', 'Pack-a-Lunch'], ['crate', 'Mystery Box spot'], ['power', 'Power switch'], ['trap', 'Electric trap'], ['turret', 'Turret'], ['nade', 'Cling-tex wall-buy'], ['clay', 'Claymore wall-buy'], ['howie', 'Howie Knife wall-buy'], ['tel', 'Stage teleporter'], ['pad', 'Teleporter link pad'], ['egg', 'Easter egg (Meteor-wright)'], ['feel', 'Film Feel (reel)'], ['pit', 'PaP zombie pit'], ['side', 'Teleporter side room']];
const SPAWNS: [string, string][] = [['pspawn', 'Player start'], ['zspawn', 'Zombie spawn point']];
const WALL_STAMPS: [string, string][] = [['window', 'Window'], ['door', 'Buyable door'], ['stairs', 'Stairs (drag a box)']];
const WALL_BUYS = new Set(['gun', 'nade', 'clay', 'howie']);
const objLayer = (t: string): LayerId => t === 'pspawn' || t === 'zspawn' ? 'spawns' : 'machines';
const MAX_IMG = 2048;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, kids: (Node | string | null)[] = []) => {
  const d = document.createElement(tag);
  for (const k in attrs) { const v = attrs[k]; if (k === 'text') d.textContent = v; else if (k.startsWith('on')) d.addEventListener(k.slice(2), v); else if (v !== false && v != null) d.setAttribute(k, String(v)); }
  for (const c of kids) if (c != null) d.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return d;
};
const OBJ_LOOK: Record<string, [string, string]> = { gun: ['#b08a4a', 'G'], perk: ['#c0504d', 'T'], power: ['#4f8fbf', 'P'], crate: ['#7a5a32', '?'], bench: ['#8a63c5', 'O'], zspawn: ['#ff00ff', 'Z'], pspawn: ['#00e0e0', 'S'], egg: ['#b8e070', 'M'], trap: ['#7ec8e8', 'E'], pad: ['#6aa0c8', 'L'], tel: ['#c8a0e8', 'T'] };

export class EditorUI {
  root: HTMLElement; canvas!: HTMLCanvasElement; ctx!: CanvasRenderingContext2D; side!: HTMLElement; statusEl!: HTMLElement;
  model: EditorModel; tool: Tool = 'select'; paintCode: PaintCode = 'wall'; brush = 1; place: ObjType | 'window' | 'door' | 'stairs' | 'turret' = 'gun';
  cam = { x: 0, y: 0, z: 1 }; overlayAlpha = 0.45; showGrid = true;
  bgCache = new Map<string, HTMLImageElement | null>(); overlay = document.createElement('canvas'); overlayDirty = true;
  ptrs = new Map<number, { x: number; y: number }>(); stroke: any = null; pinch: any = null; hover: { x: number; y: number } | null = null; spaceDown = false;
  saveT: any = null; status = ''; lastSavedAt = 0;
  onPlaytest: (map: GMap) => void = () => {};
  onExit: () => void = () => {};
  layer: EdLayer = 'logic';
  layerTool: Record<EdLayer, Tool> = { paint: 'paint', logic: 'paint' };
  subBrush = 8;
  paintKind: 'brush' | 'fill' | 'rect' | 'eraser' | 'eyedrop' = 'brush';
  texId = 1;
  sideTab: 'layers' | 'swatches' | 'prop' | 'map' | 'tex' | 'guns' | 'box' | 'props' = 'swatches';
  propKind = 'chair';
  propSnap = true;
  paintDirty = true;
  crop: { src: string; name: string; mode: 'grid' | 'manual'; tile: number; imgW: number; imgH: number; drag: { x0: number; y0: number; x1: number; y1: number } | null; texId?: number } | null = null;
  private raf = 0; private needsDraw = true;
  ps: PsTool = 'select'; active: LayerId = 'walls';
  vis: Record<LayerId, boolean> = { walls: true, textures: true, spawns: true, machines: true, props: true };
  lock: Record<LayerId, boolean> = { walls: false, textures: false, spawns: false, machines: false, props: false };
  drawer = false; stampTurn = 0; shiftDown = false; pending: { id: number; p: { x: number; y: number }; btn: number; t: any } | null = null; gesture = false; pinchEnd = 0; strokeUndo = 0; linkTel: { tf: number; ti: number } | null = null; handles: HTMLElement[] = []; showHandles = true;
  mf: { images: Record<string, string | null>; sprites: Record<string, { file: string | null; frameWidth: number; frameHeight: number }> } | null = null;
  artCache = new Map<string, ReturnType<typeof renderPropArt>>();


  constructor(root: HTMLElement) {
    this.root = root; this.model = new EditorModel();
    this.build();
    this.attach(this.model);
    (window as any).__ed = this;
  }

  // ---------- lifecycle ----------
  async open() {
    this.root.classList.remove('hidden');
    if (!(this as any)._loaded) {
      (this as any)._loaded = true;
      const saved = await loadAutosave();
      if (saved) { try { this.attach(EditorModel.fromJSON(saved.json)); this.setStatus('Picked up where you left off (saved on this device).'); } catch { this.setStatus('The saved map could not be read, so this is a new map.', true); } }
      else this.setStatus('New map. Switch to PAINT to stamp textures, or stay on LOGIC to place walls, doors and machines.');
    }
    if (!this.mf) fetch(this.texUrl('assets/manifest.json'), { cache: 'no-cache' }).then(r => r.json()).then(j => { this.mf = j; this.refresh(); }).catch(() => {});
    this.resize(); this.fit(); this.refresh(); this.loop();
  }
  // ---------- real game art (S) ----------
  /** image key the game uses for an object, or a sprite sheet for spawns */
  artKey(t: string, o?: any): string {
    const perk: Record<string, string> = { ironhide: 'perk_jugg', quickhands: 'perk_speedy', rapidpulse: 'perk_tapioca', secondwind: 'perk_revive' };
    if (t === 'perk' && o && perk[o.perk]) return perk[o.perk];
    if (t === 'turret' || t === 'trap') return 'station_trap';
    if (t === 'egg') return 'egg_meteor';
    if (t === 'feel') return 'feel_reel';
    if (t === 'pspawn') return 'sprite:player';
    if (t === 'zspawn') return 'sprite:zombie_walker';
    if (t === 'pit') return 'sprite:zombie_crawler';
    if (t === 'side') return 'station_tel';
    return 'station_' + t;
  }
  /** loaded image + source rect for an art key, or null while loading / missing */
  art(key: string): { im: HTMLImageElement; sx: number; sy: number; sw: number; sh: number } | null {
    if (!this.mf) return null;
    if (key.startsWith('sprite:')) {
      const sp = this.mf.sprites[key.slice(7)]; if (!sp || !sp.file) return null;
      const im = this.bgImage(this.texUrl('assets/' + sp.file)); if (!im) return null;
      return { im, sx: 0, sy: 0, sw: sp.frameWidth || im.width, sh: sp.frameHeight || im.height };
    }
    const f = this.mf.images[key]; if (!f) return null;
    const im = this.bgImage(this.texUrl('assets/' + f)); if (!im) return null;
    return { im, sx: 0, sy: 0, sw: im.width, sh: im.height };
  }
  propArtFor(kind: string, face: any, w: number, h: number) {
    const k = kind + '|' + face + '|' + Math.round(w) + '|' + Math.round(h);
    if (!this.artCache.has(k)) this.artCache.set(k, PROP_ART_KINDS.has(kind) ? renderPropArt(kind, face, w, h, 7, 2) : null);
    return this.artCache.get(k) || null;
  }
  close() { this.root.classList.add('hidden'); cancelAnimationFrame(this.raf); }
  attach(m: EditorModel) {
    this.model = m; m.onChange = () => { this.overlayDirty = true; this.refresh(); this.scheduleSave(); };
    this.overlayDirty = true; this.fit(); this.refresh();
  }
  scheduleSave() {
    clearTimeout(this.saveT);
    this.saveT = setTimeout(async () => { try { await saveAutosave(this.model.toJSON()); this.lastSavedAt = Date.now(); this.setSaved('Saved on this device'); } catch (e) { this.setSaved('Could not autosave: ' + (e as Error).message); } }, 800);
  }
  async saveNow() { clearTimeout(this.saveT); await saveAutosave(this.model.toJSON()); this.lastSavedAt = Date.now(); this.setSaved('Saved on this device'); }
  setStatus(t: string, bad = false) { this.status = t; if (this.statusEl) { this.statusEl.textContent = t; this.statusEl.classList.toggle('bad', bad); } }
  setSaved(t: string) { const s = this.root.querySelector('#ed-saved'); if (s) s.textContent = t; }

  // ---------- DOM ----------
  build() {
    this.root.textContent = '';
    const bar = el('div', { class: 'ed-bar' }, [
      el('button', { id: 'ed-exit', text: 'Exit', onclick: () => { this.saveNow().catch(() => {}); this.onExit(); } }),
      el('span', { class: 'sep' }),
      el('button', { id: 'ed-undo', text: 'Undo', title: 'Undo (Ctrl+Z)', onclick: () => this.model.undo() }),
      el('button', { id: 'ed-redo', text: 'Redo', title: 'Redo (Ctrl+Y)', onclick: () => this.model.redo() }),
      el('span', { class: 'sep' }),
      el('button', { id: 'ed-expand', text: 'Expand ▾', title: 'Grow the map by one map-sized chunk in any direction', onclick: () => { const mm = this.root.querySelector('#ed-expand-menu') as HTMLElement; mm.classList.toggle('hidden'); } }),
      el('button', { id: 'ed-drawer', class: 'drawer-btn', text: 'Panels', title: 'Show or hide the Layers / Palette / Properties panel', onclick: () => { this.drawer = !this.drawer; this.refresh(); } }),
      el('button', { id: 'ed-play', class: 'go test-big', text: 'TEST', title: 'Play this map right now. Back to Editor keeps your work.', onclick: () => this.playtest() }),
      el('span', { class: 'sep' }),
      el('select', { id: 'ed-floor', onchange: (e: Event) => { this.model.setFloor(+(e.target as HTMLSelectElement).value); this.overlayDirty = true; this.refresh(); } }),
      el('button', { text: '+ Floor', onclick: () => { this.model.push(); this.model.addFloor(); this.model.changed(false); } }),
      el('button', { text: '− Floor', onclick: () => { if (this.model.map.floors.length < 2) return this.setStatus('A map needs at least one floor.', true); if (!confirm('Delete this floor?')) return; this.model.push(); this.model.removeFloor(); this.model.changed(false); } }),
      el('button', { id: 'ed-layer', class: 'layer-tog', text: 'LOGIC', title: 'Switch between painting textures and walls / items (Tab)', onclick: () => this.swapEdLayer() }),
      el('span', { id: 'ed-saved', class: 'saved' })
    ]);
    const opts = el('div', { class: 'ed-opts', id: 'ed-opts' });
    const tools = el('div', { class: 'ed-tools', id: 'ed-tools' }, PS_TOOLS.map(([t, n, ic, k]) =>
      el('button', { id: 'ed-ps-' + t, class: 'pst', 'data-icon': ic, title: `${n} (${k})`, text: n, onclick: () => this.setPs(t) })));
    const wrap = el('div', { class: 'ed-canvaswrap' });
    this.canvas = el('canvas', { id: 'ed-canvas' }); this.ctx = this.canvas.getContext('2d')!;
    wrap.appendChild(this.canvas);
    // '+' handles on every edge and corner of the map, plus the Expand menu (3 x 3 compass)
    this.handles = EXPAND_DIRS.map(d => { const b = el('button', { class: 'ed-plus', 'data-dir': d, title: 'Add a chunk to the ' + EXPAND_NAME[d], text: '+', onclick: () => this.expand(d) }); wrap.appendChild(b); return b; });
    const grid: (ExpandDir | null)[] = ['nw', 'n', 'ne', 'w', null, 'e', 'sw', 's', 'se'];
    wrap.appendChild(el('div', { id: 'ed-expand-menu', class: 'ed-expand-menu hidden' }, [
      el('p', { class: 'hint', text: 'Add one chunk the size of the original map. Everything on every floor keeps its place.' }),
      el('div', { class: 'ex-grid' }, grid.map(d => d ? el('button', { 'data-dir': d, text: EXPAND_ARROW[d] + ' ' + d.toUpperCase(), onclick: () => this.expand(d) }) : el('button', { text: '✕', title: 'Close', onclick: () => this.root.querySelector('#ed-expand-menu')!.classList.add('hidden') }))),
      el('label', { class: 'fld' }, ['Show + handles', el('input', { type: 'checkbox', checked: 'checked', onchange: (e: Event) => { this.showHandles = (e.target as HTMLInputElement).checked; this.needsDraw = true; } })])
    ]));
    this.side = el('div', { class: 'ed-side', id: 'ed-side' });
    this.root.appendChild(bar);
    this.root.appendChild(opts);
    this.root.appendChild(el('div', { class: 'ed-main' }, [tools, wrap, this.side]));
    // input
    const cv = this.canvas;
    cv.addEventListener('pointerdown', e => this.onDown(e));
    cv.addEventListener('pointermove', e => this.onMove(e));
    cv.addEventListener('pointerup', e => this.onUp(e));
    cv.addEventListener('pointercancel', e => this.onUp(e));
    cv.addEventListener('pointerleave', () => { this.hover = null; this.needsDraw = true; });
    cv.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('keydown', e => this.onKey(e, true));
    addEventListener('keyup', e => this.onKey(e, false));
    addEventListener('resize', () => { if (!this.root.classList.contains('hidden')) { this.resize(); this.needsDraw = true; } });
  }

  refresh() {
    const m = this.model, fsel = this.root.querySelector('#ed-floor') as HTMLSelectElement;
    fsel.textContent = '';
    m.map.floors.forEach((f, i) => { const o = el('option', { value: i, text: `${i + 1}. ${f.name}` }); if (i === m.fi) (o as HTMLOptionElement).selected = true; fsel.appendChild(o); });
    this.syncPs();
    for (const [t] of PS_TOOLS) this.root.querySelector('#ed-ps-' + t)!.classList.toggle('on', this.ps === t);
    this.side.classList.toggle('open', this.drawer);
    this.root.querySelector('#ed-drawer')!.classList.toggle('on', this.drawer);
    this.renderOpts();
    const lb = this.root.querySelector('#ed-layer') as HTMLButtonElement | null;
    if (lb) { lb.textContent = this.layer === 'paint' ? 'PAINT' : 'LOGIC'; lb.classList.toggle('paint', this.layer === 'paint'); }

    (this.root.querySelector('#ed-undo') as HTMLButtonElement).disabled = !m.undoStack.length;
    (this.root.querySelector('#ed-redo') as HTMLButtonElement).disabled = !m.redoStack.length;
    this.renderSide();
    this.needsDraw = true;
  }

  renderSide() {
    const m = this.model, s = this.side, f = m.floor(), leg = legendOf(m.map);
    s.textContent = '';
    // old tab names (tests, saved habits) map onto the new panels
    if (this.sideTab === 'tex') { this.setActive('textures', false); this.sideTab = 'swatches'; }
    if (this.sideTab === 'props') { this.setActive('props', false); this.sideTab = 'swatches'; }
    const tabs = el('div', { class: 'ed-tabs' }, ([['layers', 'Layers'], ['swatches', 'Palette'], ['prop', 'Properties'], ['map', 'Map'], ['guns', 'Guns'], ['box', 'Box']] as const).map(([id, n]) =>
      el('button', { class: this.sideTab === id ? 'on' : '', text: n, onclick: () => { this.sideTab = id; this.refresh(); } })));
    s.appendChild(tabs);
    if (this.sideTab === 'guns') { this.renderGunPanel(); return; }
    if (this.sideTab === 'box') { this.renderBoxPanel(); return; }
    if (this.sideTab === 'layers') { this.renderLayers(); return; }
    if (this.sideTab === 'swatches') { this.renderPalette(); return; }
    if (this.sideTab === 'prop') { this.renderProps(); return; }
    const sec = (title: string, kids: (Node | null)[], open = true) => { const d = el('details', { class: 'sec', open: open ? 'open' : false }, [el('summary', { text: title }), ...kids]); s.appendChild(d); return d; };
    const chip = (text: string, on: boolean, fn: () => void, color?: string) => { const b = el('button', { class: 'chip' + (on ? ' on' : ''), text, onclick: (e: Event) => { e.preventDefault(); fn(); } }); if (color) b.style.borderColor = color; return b; };
    const it = m.selItem();
    // pictures and files
    sec('Pictures and files', [
      el('div', { class: 'chips' }, [
        this.fileBtn('Background picture', 'image/*', 'ed-in-bg', f2 => this.importBg(f2)),
        this.fileBtn('Collision picture', 'image/*', 'ed-in-col', f2 => this.importCol(f2)),
        this.fileBtn('Load map (.json)', '.json,application/json', 'ed-in-json', f2 => this.importJSON(f2)),
        el('button', { id: 'ed-export', text: 'Save map (.json)', onclick: () => this.exportJSON() }),
        el('button', { text: 'Download colour template', onclick: () => this.downloadTemplate() }),
        el('button', { text: "Download this floor's collision PNG", onclick: () => this.downloadCollision() }),
        el('button', { text: 'New map', onclick: () => { if (!confirm('Start a new empty map? (Save this one first if you want to keep it.)')) return; this.attach(new EditorModel(newMap())); this.scheduleSave(); } })
      ]),
      el('p', { class: 'hint', text: `Floor size: ${f.cols} × ${f.rows} cells. ${f.bg ? 'Has a background picture.' : 'No background picture.'} Draw the collision picture the same size as the background.` })
    ], !it);
    // map settings
    const name = el('input', { type: 'text', maxlength: 40, value: m.map.name, onchange: (e: Event) => { m.push(); m.map.name = (e.target as HTMLInputElement).value.slice(0, 40) || 'My map'; m.changed(false); } });
    const fname = el('input', { type: 'text', maxlength: 30, value: f.name, onchange: (e: Event) => { m.push(); f.name = (e.target as HTMLInputElement).value.slice(0, 30) || 'Floor'; m.changed(false); } });
    const cellPx = el('input', { type: 'number', min: 4, max: 256, value: m.map.cellPx, onchange: (e: Event) => { m.push(); m.map.cellPx = Math.max(4, Math.min(256, +(e.target as HTMLInputElement).value | 0)); m.changed(false); this.setStatus('Tile size changed. It applies the next time you load a picture.'); } });
    const alpha = el('input', { type: 'range', min: 0, max: 100, value: Math.round(this.overlayAlpha * 100), oninput: (e: Event) => { this.overlayAlpha = +(e.target as HTMLInputElement).value / 100; this.needsDraw = true; } });
    sec('Map settings', [this.field('Map name', name), this.field('Floor name', fname), this.field('Tile size (picture pixels per cell)', cellPx), this.field('Colour overlay', alpha),
      this.field('Grid', el('input', { type: 'checkbox', checked: this.showGrid ? 'checked' : false, onchange: (e: Event) => { this.showGrid = (e.target as HTMLInputElement).checked; this.needsDraw = true; } }))], false);

    const egg = m.map.egg || defaultEgg();
    const need = el('input', { type: 'number', min: 1, max: 12, value: egg.need, onchange: (e: Event) => { m.push(); m.setEgg({ need: Math.max(1, +(e.target as HTMLInputElement).value | 0) }); m.changed(false); } });
    const vol = el('input', { type: 'range', min: 0, max: 100, value: Math.round((egg.volume ?? 0.6) * 100), oninput: (e: Event) => { m.setEgg({ volume: +(e.target as HTMLInputElement).value / 100 }); } }) as HTMLInputElement;
    vol.onchange = () => { m.push(); m.setEgg({ volume: +vol.value / 100 }); m.changed(false); };
    const songBtn = el('button', { id: 'ed-upload-song', text: egg.songName ? ('Song: ' + egg.songName) : 'Upload easter egg song', onclick: () => this.uploadEggSong() });
    const clearSong = egg.song ? el('button', { text: 'Remove song (use placeholder tune)', onclick: () => { m.push(); const e = { ...(m.map.egg || defaultEgg()) }; delete e.song; delete e.songName; m.map.egg = e; m.changed(false); } }) : null;
    const pwr = m.map.power || defaultPower();
    const cons = el('select') as HTMLSelectElement;
    (['none', 'gremlin', 'brute'] as PowerConsequence[]).forEach(k => cons.appendChild(el('option', { value: k, text: CONSEQUENCE_LABEL[k], ...(pwr.consequence === k ? { selected: 'selected' } : {}) })));
    cons.onchange = () => { m.push(); m.setPower({ consequence: cons.value as PowerConsequence }); m.changed(false); };
    sec('Power tradeoff', [
      el('p', { class: 'hint', text: 'Turning the power on opens any doors marked “Opens when power turns on” (Keno’s theater curtain). Pick what else happens. Keno uses Gas Gremlins, like Kino’s crawlers, plus dog rounds.' }),
      this.field('After power', cons)
    ], false);

    sec('Meteor-wright easter egg', [
      el('p', { class: 'hint', text: 'Place Meteor-wright rocks with the Easter egg tool on the LOGIC layer (or Props is just furniture). Hold USE on each in play. When this many are found, the song plays.' }),
      this.field('Rocks needed', need), this.field('Song volume', vol), songBtn, clearSong
    ], false);
    // legend
    const legKids: Node[] = CLASSES.map(k => this.field(LABEL[k as PaintCode], el('input', { type: 'color', value: (leg as any)[k], onchange: (e: Event) => { m.push(); m.setLegend(k, (e.target as HTMLInputElement).value); m.changed(false); } })));
    legKids.push(this.field('Colour tolerance', el('input', { type: 'number', min: 10, max: 200, value: leg.tol, onchange: (e: Event) => { m.push(); m.setLegend('tol', Math.max(10, Math.min(200, +(e.target as HTMLInputElement).value | 0))); m.changed(false); } })));
    legKids.push(el('p', { class: 'hint', text: 'Black, white or any other colour counts as walkable. Changing a colour re-reads the collision picture.' }));
    sec('Colour legend', legKids, false);
    // warnings and status
    const warn = m.warnings();
    if (warn.length) sec('Before you play', warn.map(w => el('p', { class: 'warn', text: w })));
  }
  // ---------- Photoshop-style tools, layers, palette, properties ----------
  /** keep the left-toolbar tool and the active layer in step with tool/layer (tests and Tab set those directly) */
  expand(d: ExpandDir) {
    const m = this.model, ch = chunkOf(m.map);
    m.push(); const r = m.expand(d);
    if (!r) { m.undoStack.pop(); this.setStatus('The map is as big as it can get (512 cells a side).', true); return; }
    this.cam.x += r.ox * C; this.cam.y += r.oy * C;
    m.changed(true); this.paintDirty = true; this.fit();
    this.root.querySelector('#ed-expand-menu')?.classList.add('hidden');
    this.setStatus(`Added a ${ch.cols} × ${ch.rows} chunk to the ${EXPAND_NAME[d]} on every floor. The map is now ${r.cols} × ${r.rows}. Undo puts it back.`);
  }
  /** keep the '+' handles on the map's edges and corners (clamped on screen) */
  placeHandles() {
    const f = this.model.floor(), { W, H } = this.view(), z = this.cam.z;
    const x0 = (0 - this.cam.x) * z + W / 2, y0 = (0 - this.cam.y) * z + H / 2, x1 = x0 + f.cols * C * z, y1 = y0 + f.rows * C * z, g = 20;
    const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    for (const b of this.handles) {
      const d = b.dataset.dir!; b.classList.toggle('hidden', !this.showHandles);
      const x = d.includes('w') ? x0 - g : d.includes('e') ? x1 + g : (x0 + x1) / 2, y = d.includes('n') ? y0 - g : d.includes('s') ? y1 + g : (y0 + y1) / 2;
      b.style.left = cl(x, 18, W - 18) + 'px'; b.style.top = cl(y, 18, H - 18) + 'px';
    }
  }
  syncPs() {
    const t = this.tool;
    this.ps = t === 'pan' ? 'pan' : t === 'select' ? 'select' : t === 'place' ? 'stamp' : this.paintKind;
    if (this.layer === 'paint' && this.active !== 'textures') this.active = 'textures';
    if (this.layer === 'logic' && this.active === 'textures') this.active = 'walls';
    if (t === 'place' && this.layer === 'logic') {
      const p = this.place as string;
      if (p === 'window' || p === 'door' || p === 'stairs') this.active = 'walls';
      else if (this.active !== 'props') this.active = objLayer(p);
    }
  }
  setPs(t: PsTool) {
    if (t === 'pan' || t === 'select') this.tool = t;
    else if (t === 'stamp') {
      this.tool = 'place';
      const p = this.place as string;
      if ((this.active === 'textures' || this.active === 'walls') && !WALL_STAMPS.some(w => w[0] === p)) this.active = objLayer(p);
      this.layer = 'logic';
      if (this.active === 'machines' && !MACHINES.some(w => w[0] === p)) this.place = 'gun';
      if (this.active === 'spawns' && !SPAWNS.some(w => w[0] === p)) this.place = 'zspawn';
    } else {
      this.tool = 'paint'; this.paintKind = t;
      if (this.active !== 'textures' && this.active !== 'walls') { this.active = 'walls'; this.layer = 'logic'; }
    }
    this.layerTool[this.layer] = this.tool; this.ps = t;
    this.refresh();
  }
  setActive(L: LayerId, refresh = true) {
    this.active = L; this.layer = L === 'textures' ? 'paint' : 'logic';
    if (L === 'machines' || L === 'spawns' || L === 'props') {
      if (this.tool === 'paint') this.tool = 'place';
      if (L !== 'props') { const ok = (L === 'spawns' ? SPAWNS : MACHINES).map(x => x[0]); if (!ok.includes(this.place as string)) this.place = ok[0] as any; }
    } else if (this.tool === 'place' && !(L === 'walls' && WALL_STAMPS.some(w => w[0] === this.place))) this.tool = 'paint';
    if (refresh) this.refresh();
  }
  /** which layer a hit-tested selection lives on */
  selLayer(sel: { kind: string; i: number } | null): LayerId | null {
    if (!sel) return null;
    if (sel.kind === 'prop') return 'props';
    if (sel.kind === 'obj') { const o = this.model.floor().objects[sel.i]; return o ? objLayer(o.t) : null; }
    return 'walls';
  }
  locked(L: LayerId | null) { if (L && (this.lock[L] || !this.vis[L])) { this.setStatus(`The ${LAYERS.find(x => x[0] === L)![1]} layer is ${this.lock[L] ? 'locked' : 'hidden'}. Unlock or show it in Layers.`, true); return true; } return false; }
  turn(dir: 1 | -1) {
    const m = this.model;
    if (m.sel) { m.push(); if (m.turnSel(dir)) m.changed(false); else m.undoStack.pop(); return; }
    this.stampTurn = (this.stampTurn + dir + 8) % 8; this.refresh();
  }
  renderOpts() {
    const o = this.root.querySelector('#ed-opts') as HTMLElement | null; if (!o) return;
    o.textContent = '';
    const chip = (t: string, on: boolean, fn: () => void, title = '') => el('button', { class: 'chip' + (on ? ' on' : ''), text: t, title, onclick: (e: Event) => { e.preventDefault(); fn(); } });
    const add = (...n: (Node | null)[]) => n.forEach(x => x && o.appendChild(x));
    const tn = PS_TOOLS.find(x => x[0] === this.ps)!, ln = LAYERS.find(x => x[0] === this.active)![1];
    add(el('b', { class: 'opt-name', text: `${tn[2]} ${tn[1]}` }), el('span', { class: 'opt-layer', text: 'on ' + ln }));
    const m = this.model;
    if (this.tool === 'paint') {
      add(el('span', { class: 'opt-lbl', text: 'Size' }));
      ([['Cell', 8], ['½', 4], ['¼', 2], ['⅛', 1]] as [string, number][]).forEach(([n, v]) => add(chip(n, this.subBrush === v, () => { this.subBrush = v; this.refresh(); }, 'Brush size inside a cell ([ and ])')));
      if (this.layer === 'logic' && this.subBrush === 8) [1, 2, 3, 5].forEach(n => add(chip(n + '×' + n, this.brush === n, () => { this.brush = n; this.refresh(); })));
      if (this.layer === 'logic') add(el('span', { class: 'opt-cur', text: this.paintKind === 'eraser' ? 'Erases to walkable' : LABEL[this.paintCode] }));
      else { const tx = m.textures().find(t => t.id === this.texId); add(el('span', { class: 'opt-cur', text: this.paintKind === 'eraser' ? 'Erases texture' : 'Texture: ' + (tx ? tx.name : '?') })); }
    } else if (this.tool === 'place') {
      const all = [...MACHINES, ...SPAWNS, ...WALL_STAMPS];
      add(el('span', { class: 'opt-cur', text: this.active === 'props' ? 'Prop: ' + (PROP_DEFS[this.propKind]?.name || this.propKind) : 'Placing: ' + ((all.find(x => x[0] === this.place) || ['', this.place])[1]) }));
      if (this.place === 'window' || this.place === 'door') [1, 2, 3, 5].forEach(n => add(chip(n + '×' + n, this.brush === n, () => { this.brush = n; this.refresh(); })));
      if (this.active !== 'walls') add(chip('↺', false, () => this.turn(-1), 'Turn 45° back (Shift+R)'), el('span', { class: 'opt-cur', text: this.stampTurn * 45 + '°' }), chip('↻', false, () => this.turn(1), 'Turn 45° (R)'));
      if (this.active === 'props') add(chip('Snap', this.propSnap, () => { this.propSnap = !this.propSnap; this.refresh(); }, 'Snap to the 1/8 grid'));
    } else if (this.tool === 'select') {
      if (m.sel) add(chip('↺ 45°', false, () => this.turn(-1), 'Shift+R'), chip('↻ 45°', false, () => this.turn(1), 'R'), chip('Duplicate', false, () => { m.push(); if (m.duplicateGroup()) m.changed(false); else m.undoStack.pop(); }, 'Ctrl+D'), chip('Delete', false, () => { m.push(); m.deleteGroup(); m.changed(true); }), m.group().length > 1 ? el('span', { class: 'opt-cur', text: m.group().length + ' selected' }) : null);
      else add(el('span', { class: 'opt-cur', text: 'Tap to select, drag to move (Shift = free). Drag empty space to box-select; Shift-click adds.' }));
    } else add(el('span', { class: 'opt-cur', text: 'Drag to scroll. Pinch, two fingers or the wheel to zoom.' }));
    add(el('span', { class: 'sep' }), chip('−', false, () => { const { W, H } = this.view(); this.zoomAt(W / 2, H / 2, 1 / 1.25); }, 'Zoom out'), chip('Fit', false, () => this.fit()), chip('+', false, () => { const { W, H } = this.view(); this.zoomAt(W / 2, H / 2, 1.25); }, 'Zoom in'));
    this.statusEl = el('span', { class: 'status', id: 'ed-status', text: this.status }); this.statusEl.classList.toggle('bad', false);
    add(this.statusEl);
  }
  renderLayers() {
    const s = this.side;
    s.appendChild(el('p', { class: 'hint', text: 'Pick the layer you are working on. The eye hides a layer, the lock stops edits to it.' }));
    for (const [id, name] of LAYERS) {
      const row = el('div', { class: 'ly-row' + (this.active === id ? ' on' : ''), 'data-layer': id }, [
        el('button', { class: 'ly-eye' + (this.vis[id] ? ' on' : ''), title: 'Show / hide', text: this.vis[id] ? '👁' : '–', onclick: () => { this.vis[id] = !this.vis[id]; this.paintDirty = true; this.refresh(); } }),
        el('button', { class: 'ly-lock' + (this.lock[id] ? ' on' : ''), title: 'Lock / unlock', text: this.lock[id] ? '🔒' : '🔓', onclick: () => { this.lock[id] = !this.lock[id]; this.refresh(); } }),
        el('button', { class: 'ly-name', text: name, onclick: () => { this.setActive(id, false); this.sideTab = 'swatches'; this.refresh(); } })
      ]);
      s.appendChild(row);
    }
  }
  /** AS: the selection box of one prop or object (world centre, size, angle) */
  selBox(q: { kind: string; i: number }): { x: number; y: number; w: number; h: number; rot: number; cell?: boolean } | null {
    const f = this.model.floor();
    const cr = (q.kind === 'window' || q.kind === 'door' || q.kind === 'stairs' || (q.kind === 'obj' && f.objects[q.i]?.t === 'trap')) ? this.model.cellRect(q.kind, q.i) : null;
    if (cr) { const l = this.selLayer(q as any); if (l && this.lock[l]) return null; return { x: (cr.x + cr.w / 2) * C, y: (cr.y + cr.h / 2) * C, w: cr.w * C, h: cr.h * C, rot: 0, cell: true }; }
    if (q.kind === 'prop') { if (this.lock.props) return null; const p = (f.props || [])[q.i]; if (!p) return null; const { w, h, rot } = propSize(p); return { x: p.x, y: p.y, w, h, rot }; }
    if (q.kind === 'obj') { const o = f.objects[q.i]; if (!o) return null; const l = objLayer(o.t); if (this.lock[l]) return null; return objBox(o, C); }
    return null;
  }
  /** AS: per-item toggles, saved in the map: Keep aspect ratio, Snap rotation (15°), Snap to grid */
  shapeToggles(it: any) {
    const m = this.model, cb = (label: string, key: string) => el('label', { class: 'fld' }, [label, el('input', { type: 'checkbox', ...(it[key] !== false ? { checked: 'checked' } : {}), onchange: (e: Event) => { m.push(); if ((e.target as HTMLInputElement).checked) delete it[key]; else it[key] = false; m.changed(false); } })]);
    return el('div', { class: 'ed-toggles' }, [cb('Keep aspect ratio', 'keep'), cb('Snap rotation (15°)', 'snapRot'), cb('Snap to grid', 'snapGrid')]);
  }
  selSection() {
    const m = this.model, it = m.selItem();
    if (!it || !m.sel || m.sel.kind === 'prop') return;
    const d = el('details', { class: 'sec', open: 'open' }, [el('summary', { text: 'Selected: ' + this.selName() }), this.shapeToggles(it), ...this.propSheet(it)]);
    this.side.appendChild(d);
  }
  renderPalette() {
    const s = this.side, A = this.active, leg = legendOf(this.model.map);
    const chip = (text: string, on: boolean, fn: () => void, color?: string) => { const b = el('button', { class: 'chip' + (on ? ' on' : ''), text, onclick: (e: Event) => { e.preventDefault(); fn(); } }); if (color) b.style.borderColor = color; return b; };
    s.appendChild(el('h4', { text: LAYERS.find(x => x[0] === A)![1] }));
    if (A === 'textures') { this.renderTexPanel(); return; }
    if (A === 'props') { this.renderPropsPanel(); return; }
    if (A === 'walls') {
      s.appendChild(el('div', { class: 'chips' }, PAINT_CODES.map(p => chip(LABEL[p], this.tool === 'paint' && this.paintCode === p, () => { this.paintCode = p; if (this.tool !== 'paint') this.setPs('brush'); else this.refresh(); }, p === 'walk' ? '#fff' : (leg as any)[p]))));
      s.appendChild(el('p', { class: 'hint', text: 'Paint walls and zones with Brush, Fill or Rect. Windows and doors are painted over a wall; stairs are a dragged rectangle.' }));
      s.appendChild(el('div', { class: 'chips' }, WALL_STAMPS.map(([k, n]) => chip(n, this.tool === 'place' && this.place === k, () => { this.place = k as any; this.setPs('stamp'); }))));
    } else {
      const list = A === 'spawns' ? SPAWNS : MACHINES;
      s.appendChild(el('div', { class: 'tex-grid pal-grid' }, list.map(([k, n]) => el('button', { class: this.tool === 'place' && this.place === k ? 'on' : '', 'data-kind': k, onclick: () => { this.place = k as any; this.setPs('stamp'); } }, [this.thumb(k), n]))));
      s.appendChild(el('p', { class: 'hint', text: A === 'spawns' ? 'Player start: one per map. Zombie spawn points: zombies also climb in at windows. Zombie spawn zones are painted on the Walls & zones layer.' : 'Wall-buys (guns, grenades, claymores, knife) snap to a wall. Tap a placed item with Select to set its price and options.' }));
    }
    this.selSection();
  }
  renderProps() {
    const m = this.model, it = m.selItem(), s = this.side;
    if (it && m.sel && m.sel.kind === 'prop') { this.renderPropsPanel(); return; }
    if (it && m.sel) { this.selSection(); return; }
    s.appendChild(el('p', { class: 'hint', text: 'Nothing selected. Use Select (V) and tap something on the map to edit its properties here.' }));
  }
  /** palette thumbnail drawn from the same art the game uses */
  thumb(k: string): HTMLCanvasElement {
    const cv = document.createElement('canvas'); cv.width = 48; cv.height = 48;
    const paint = () => { const a = this.art(this.artKey(k)); if (!a) return false; const x = cv.getContext('2d')!, r = Math.min(44 / a.sw, 44 / a.sh); x.clearRect(0, 0, 48, 48); x.drawImage(a.im, a.sx, a.sy, a.sw, a.sh, 24 - a.sw * r / 2, 24 - a.sh * r / 2, a.sw * r, a.sh * r); return true; };
    if (!paint()) { let n = 0; const iv = setInterval(() => { if (paint() || ++n > 40) clearInterval(iv); }, 150); }
    return cv;
  }
  propThumb(id: string): HTMLCanvasElement {
    const cv = document.createElement('canvas'); cv.width = 48; cv.height = 48; const x = cv.getContext('2d')!, d = PROP_DEFS[id];
    const r = this.propArtFor(id, 's', d.w, d.h);
    if (r) { const k = Math.min(44 / r.canvas.width, 44 / r.canvas.height); x.drawImage(r.canvas, 24 - r.canvas.width * k / 2, 24 - r.canvas.height * k / 2, r.canvas.width * k, r.canvas.height * k); }
    else { const a = this.art('prop:' + id); if (a) { const k = Math.min(44 / a.sw, 44 / a.sh); x.drawImage(a.im, 24 - a.sw * k / 2, 24 - a.sh * k / 2, a.sw * k, a.sh * k); } else { x.fillStyle = '#' + d.color.toString(16).padStart(6, '0'); x.fillRect(6, 12, 36, 24); } }
    return cv;
  }
  field(label: string, input: Node) { return el('label', { class: 'fld' }, [el('span', { text: label }), input]); }
  fileBtn(text: string, accept: string, id: string, cb: (f: File) => void) {
    const inp = el('input', { type: 'file', accept, id }) as HTMLInputElement;
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.value = ''; if (f) cb(f); });
    return el('label', { class: 'filebtn' }, [text, inp]);
  }
  selName() { const s = this.model.sel!, it = this.model.selItem(); if (s.kind === 'obj') return (OBJ_TYPES.find(o => o[0] === it.t) || ['', it.t])[1]; return s.kind === 'window' ? 'Window' : s.kind === 'door' ? 'Buyable door' : 'Stairs'; }
  propSheet(it: any): Node[] {
    const m = this.model, s = m.sel!, out: Node[] = [];
    const set = (k: string, v: any) => { m.push(); m.setProp(k, v); m.changed(false); };
    const num = (v: number, fn: (n: number) => void) => el('input', { type: 'number', inputmode: 'numeric', min: 0, step: 50, value: v ?? 0, onchange: (e: Event) => fn(Math.max(0, +(e.target as HTMLInputElement).value | 0)) });
    const sel = (opts: [string | number, string][], v: any, fn: (x: string) => void) => { const d = el('select', { onchange: (e: Event) => fn((e.target as HTMLSelectElement).value) }); for (const [k, n] of opts) { const o = el('option', { value: k, text: n }); if (String(k) === String(v)) (o as HTMLOptionElement).selected = true; d.appendChild(o); } return d; };
    const dirs = (v: Dir, fn: (d: Dir) => void) => el('div', { class: 'chips' }, ([['n', '↑ N'], ['e', '→ E'], ['s', '↓ S'], ['w', '← W']] as [Dir, string][]).map(([d, t]) => { const b = el('button', { class: 'chip' + (v === d ? ' on' : ''), text: t, onclick: () => fn(d) }); return b; }));
    const check = (v: boolean, fn: (b: boolean) => void) => el('input', { type: 'checkbox', checked: v ? 'checked' : false, onchange: (e: Event) => fn((e.target as HTMLInputElement).checked) });
    if (s.kind === 'window') out.push(this.field('Zombies come from', dirs(it.dir, d => set('dir', d))));
    if (s.kind === 'door') {
      out.push(this.field('Name', el('input', { type: 'text', maxlength: 24, value: it.name, onchange: (e: Event) => set('name', (e.target as HTMLInputElement).value.slice(0, 24) || 'Door') })));
      out.push(this.field('Price', num(it.cost, v => set('cost', v))));
      out.push(this.field('Opens when power turns on', check(!!it.power, b => set('power', b))));
      const links = m.doorLinks()[s.i] || [];
      out.push(el('p', { class: 'hint', id: 'ed-door-links', text: links.length >= 2 ? 'Opens the way between: ' + links.join(' ↔ ') : 'This door only touches ' + (links[0] || 'nothing') + '. Put it in a wall between two areas.' }));
    }
    if (s.kind === 'stairs') {
      out.push(this.field('Walk this way to go up', dirs(it.dir, d => set('dir', d))));
      const floors = m.map.floors.map((f, i) => [i, i === m.fi ? 'Same room (stairs start here)' : `${i + 1}. ${f.name}`] as [number, string]);
      out.push(this.field('Destination', sel(floors, it.to, v => set('to', +v))));
      out.push(el('p', { class: 'hint', text: `${it.w} × ${it.h} cells. The same spot on the other floor becomes the landing.` }));
    }
    if (s.kind === 'obj') {
      if (it.t === 'gun') {
        out.push(this.field('Weapon', sel(Object.keys(WEAPONS).filter(k => k !== 'popper').map(k => [k, WEAPONS[k].name]), it.weapon, v => set('weapon', v))));
        out.push(this.field('Price', num(it.cost, v => set('cost', v))));
        out.push(this.field('Ammo price', num(it.ammo, v => set('ammo', v))));
      } else if (it.t === 'perk') {
        out.push(this.field('Tonic', sel(Object.keys(PERKS).map(k => [k, `${PERKS[k].name} (${PERKS[k].desc})`]), it.perk, v => set('perk', v))));
        out.push(this.field('Price', num(it.cost, v => set('cost', v))));
        out.push(this.field('Needs power', check(!!it.power, b => set('power', b))));
      } else if (it.t === 'bench') {
        out.push(this.field('Price', num(it.cost, v => set('cost', v))));
        out.push(this.field('Needs power', check(!!it.power, b => set('power', b))));
      } else if (it.t === 'power') out.push(this.field('Price (0 = free)', num(it.cost || 0, v => set('cost', v))));
      else if (it.t === 'crate') out.push(el('p', { class: 'hint', text: 'Each game the Mystery Box appears at one of its spots. A teddy bear can move it.' }));
      else if (it.t === 'trap') {
        out.push(this.field('Kind', sel([['electric', 'Electric trap'], ['fire', 'Fire trap'], ['turret', 'Turret']], it.kind || 'electric', v => { m.push(); if (v === 'electric') delete it.kind; else it.kind = v; if (v === 'turret') { it.span = 1; it.cost = TURRET_COST; } m.changed(false); })));
        out.push(this.field('Price', num(it.cost || (it.kind === 'turret' ? TURRET_COST : 1000), v => set('cost', v))));
        out.push(this.field('Length (cells)', num(it.span || 3, v => set('span', Math.max(1, Math.min(8, v))))));
        const dir = el('select') as HTMLSelectElement;
        for (const d of ['e', 'w', 'n', 's']) dir.appendChild(el('option', { value: d, text: d === 'e' ? 'East (right)' : d === 'w' ? 'West (left)' : d === 'n' ? 'North (up)' : 'South (down)', ...(it.dir === d ? { selected: 'selected' } : {}) }));
        dir.onchange = () => set('dir', dir.value);
        out.push(this.field('Direction', dir));
        out.push(el('p', { class: 'hint', text: 'Place this at a doorway. It needs power, costs 1000, stays on ~25s, then cools down ~60s. Kills zombies; downs a player without Jugger-Nog.' }));
      } else if (it.t === 'pad') out.push(el('p', { class: 'hint', text: 'Lobby mainframe / landing pad. After power, link it with the stage teleporter to reach Pack-a-Lunch.' }));
      else if (it.t === 'tel') {
        const pads = m.telPads(m.fi, s.i), own = !!(it.pads && it.pads.length), linking = this.linkTel && this.linkTel.tf === m.fi && this.linkTel.ti === s.i;
        out.push(el('p', { class: 'hint', text: `Teleporter. Hold USE here to start a link, then link ${pads.length > 1 ? 'all ' + pads.length + ' pads' : 'the pad'} (any order). It unlocks only when every pad is linked. Ride it to Pack-a-Lunch for 30 seconds.` }));
        out.push(el('p', { class: 'hint', id: 'ed-tel-pads', text: own ? `Link pads: ${pads.length} (picked for this teleporter)` : `Link pads: ${pads.length} (every pad on the map, since none are picked)` }));
        out.push(el('div', { class: 'chips' }, [
          el('button', { id: 'ed-link-pads', class: linking ? 'chip on' : 'chip', text: linking ? 'Done adding pads' : 'Add link pads', onclick: () => { this.linkTel = linking ? null : { tf: m.fi, ti: s.i }; this.setStatus(this.linkTel ? 'Tap cells (any floor) to add link pads to this teleporter. Tap a linked pad again to unlink it.' : 'Link pads saved.'); this.refresh(); } }),
          own ? el('button', { text: 'Clear picked pads', onclick: () => { m.push(); delete it.pads; m.changed(false); } }) : null
        ]));
      }
      else out.push(el('p', { class: 'hint', text: it.t === 'pspawn' ? 'Where the player starts (one per map).' : 'Zombies can also appear here (handy on maps with no windows).' }));
    }
    const mv = (dx: number, dy: number) => () => { m.push(); if (m.moveSel(dx, dy)) m.changed(false); else m.undoStack.pop(); };
    out.push(el('div', { class: 'chips' }, [
      el('button', { text: '←', onclick: mv(-1, 0) }), el('button', { text: '↑', onclick: mv(0, -1) }), el('button', { text: '↓', onclick: mv(0, 1) }), el('button', { text: '→', onclick: mv(1, 0) }),
      it.dir ? el('button', { text: 'Rotate', onclick: () => { m.push(); m.rotateSel(); m.changed(false); } }) : null,
      s.kind === 'obj' && it.t !== 'trap' ? el('button', { text: '↻ 45°', onclick: () => this.turn(1) }) : null,
      el('button', { id: 'ed-delete', text: 'Delete', onclick: () => { m.push(); m.deleteGroup(); m.changed(true); } }),
      el('button', { text: 'Done', onclick: () => { m.sel = null; this.refresh(); } })
    ]));
    return out;
  }

  // ---------- files ----------
  async fileImage(file: File): Promise<HTMLImageElement> {
    const url = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Could not read that file')); r.readAsDataURL(file); });
    return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('That file is not a picture this browser can read')); im.src = url; });
  }
  toCanvas(img: HTMLImageElement, max = MAX_IMG) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
    const x = c.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, c.width, c.height); return c;
  }
  async importBg(file: File) {
    try {
      const im = await this.fileImage(file), c = this.toCanvas(im);
      let url = c.toDataURL('image/webp', 0.82); if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', 0.82);
      this.model.push(); this.model.setBackground(url, im.naturalWidth, im.naturalHeight); this.model.changed(false); this.fit();
      this.setStatus(`Background loaded (${im.naturalWidth} × ${im.naturalHeight}). Now load the colour collision picture.`);
    } catch (e) { this.setStatus((e as Error).message, true); }
  }
  async importCol(file: File) {
    try {
      const im = await this.fileImage(file), c = this.toCanvas(im, 4096), data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      this.model.push(); const n = this.model.importCollision(data); this.model.changed(false); this.fit();
      const f = this.model.floor();
      this.setStatus(`Read the collision picture: ${n.wall} wall cells, ${f.windows.length} windows, ${f.doors.length} doors, ${f.stairs.length} stairs. Check window arrows and door prices.`);
    } catch (e) { this.setStatus((e as Error).message, true); }
  }
  async importJSON(file: File) {
    try { const m = EditorModel.fromJSON(await file.text()); this.attach(m); this.scheduleSave(); this.setStatus(`Loaded "${m.map.name}" (${m.map.floors.length} floor${m.map.floors.length > 1 ? 's' : ''}).`); }
    catch (e) { this.setStatus((e as Error).message || 'That is not a Groanyard map file.', true); }
  }
  download(name: string, blob: Blob) { const a = el('a', { href: URL.createObjectURL(blob), download: name }) as HTMLAnchorElement; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  exportJSON() {
    const json = this.model.toJSON(), safe = this.model.map.name.replace(/[^\w-]+/g, '_').slice(0, 40) || 'map';
    this.download(safe + '.groanyard.json', new Blob([json], { type: 'application/json' }));
    this.setStatus(`Saved ${safe}.groanyard.json (${Math.round(json.length / 1024)} KB). It opens here and in the PocketOS editor.`);
    return json;
  }
  collisionCanvas(fi = this.model.fi) {
    const img = this.model.collisionImageData(fi), c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    c.getContext('2d')!.putImageData(new ImageData(img.data as any, img.width, img.height), 0, 0); return c;
  }
  downloadCollision() { this.collisionCanvas().toBlob(b => b && this.download(`${this.model.floor().name.replace(/[^\w-]+/g, '_')}_collision.png`, b), 'image/png'); this.setStatus('Downloaded this floor\'s collision picture. Paint over it in any art app and load it back.'); }
  templateCanvas() {
    const leg = legendOf(this.model.map), c = document.createElement('canvas'); c.width = 960; c.height = 640;
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, 960, 640);
    x.fillStyle = '#000'; x.font = 'bold 26px sans-serif'; x.fillText('Groanyard collision picture colours', 24, 40); x.font = '18px sans-serif';
    const rows: [string, string][] = [['wall', 'Wall (blocks everyone and bullets)'], ['invis', 'Invisiwall (blocks like a wall, never drawn in game)'], ['window', 'Window (zombies tear boards and climb in)'], ['door', 'Buyable door (costs points to open)'], ['stairs', 'Stairs (go to another floor)'], ['zspawn', 'Zombie spawn zone (outside)'], ['pspawn', 'Player start'], ['walk', 'Black, white or any other colour = walkable']];
    rows.forEach(([k, t], i) => { x.fillStyle = k === 'walk' ? '#fff' : (leg as any)[k]; x.fillRect(24, 62 + i * 40, 32, 32); x.strokeStyle = '#000'; x.strokeRect(24, 62 + i * 40, 32, 32); x.fillStyle = '#000'; x.fillText((k === 'walk' ? '' : String((leg as any)[k]).toUpperCase() + '  ') + t, 70, 84 + i * 40); });
    const plan = ['MMMMMMMMMMMMMMMMMMMM', 'MRRRRRRGRRRRRRGRRRRM', 'MR.................RM', 'MG.......C........RM', 'MR.................GM', 'MRRRRRBBRRRRRR.YY.RM', 'MR............R.YY.RM', 'MR............R....RM', 'MRRRRRRGRRRRRRRRGRRRM', 'MMMMMMMMMMMMMMMMMMMMM'];
    const map: Record<string, string> = { R: leg.wall, G: leg.window, B: leg.door, Y: leg.stairs, M: leg.zspawn, C: leg.pspawn, '.': '#ffffff' };
    plan.forEach((row, yy) => { for (let xx = 0; xx < row.length; xx++) { x.fillStyle = map[row[xx]] || '#fff'; x.fillRect(520 + xx * 20, 70 + yy * 20, 20, 20); } });
    x.fillStyle = '#000'; x.font = '16px sans-serif';
    x.fillText(`Example: one square = one cell = ${this.model.map.cellPx} picture pixels.`, 520, 300);
    ['Draw the collision picture the same size as your', 'background picture. Paint solid colours, no blur.', 'Stairs: paint yellow on the lower floor, then set', 'their direction and floor in the editor.', 'Walk past the middle of the stairs to change floor.'].forEach((t, i) => x.fillText(t, 24, 380 + i * 26));
    return c;
  }
  downloadTemplate() { this.templateCanvas().toBlob(b => b && this.download('groanyard_colour_template.png', b), 'image/png'); }

  // ---------- play test ----------
  playtest() {
    const w = this.model.warnings();
    this.saveNow().catch(() => {});
    if (w.length) this.setStatus(w.join(' '), true);
    const map = parseMap(this.model.toJSON());
    if (!this.model.playerSpawn()) {
      const f = map.floors[this.model.fi] || map.floors[0];
      const x = Math.max(0, Math.min(f.cols - 1, Math.floor(this.cam.x / C)));
      const y = Math.max(0, Math.min(f.rows - 1, Math.floor(this.cam.y / C)));
      f.objects.push({ t: 'pspawn', x, y });
    }
    this.onPlaytest(map);
  }

  // ---------- view ----------
  resize() {
    const r = this.canvas.parentElement!.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.max(10, Math.round(r.width * dpr)); this.canvas.height = Math.max(10, Math.round(r.height * dpr));
    this.canvas.style.width = r.width + 'px'; this.canvas.style.height = r.height + 'px';
  }
  view() { const dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth); return { W: this.canvas.clientWidth, H: this.canvas.clientHeight, dpr }; }
  fit() {
    const f = this.model.floor(), { W, H } = this.view();
    if (!W || !H) return;
    this.cam.z = Math.max(0.05, Math.min(4, Math.min(W / (f.cols * C), H / (f.rows * C)) * 0.92));
    this.cam.x = f.cols * C / 2; this.cam.y = f.rows * C / 2; this.needsDraw = true;
  }
  toWorld(sx: number, sy: number) { const { W, H } = this.view(); return { x: (sx - W / 2) / this.cam.z + this.cam.x, y: (sy - H / 2) / this.cam.z + this.cam.y }; }
  toCell(sx: number, sy: number) { const w = this.toWorld(sx, sy); return { x: Math.floor(w.x / C), y: Math.floor(w.y / C) }; }
  /** screen position (CSS px, relative to the canvas) of a cell centre: used by tests */
  cellToScreen(cx: number, cy: number) { const { W, H } = this.view(); return { x: ((cx + 0.5) * C - this.cam.x) * this.cam.z + W / 2, y: ((cy + 0.5) * C - this.cam.y) * this.cam.z + H / 2 }; }
  zoomAt(sx: number, sy: number, k: number) { const a = this.toWorld(sx, sy); this.cam.z = Math.max(0.05, Math.min(6, this.cam.z * k)); const b = this.toWorld(sx, sy); this.cam.x += a.x - b.x; this.cam.y += a.y - b.y; this.needsDraw = true; }

  // ---------- input ----------
  local(e: PointerEvent | WheelEvent) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  onDown(e: PointerEvent) {
    e.preventDefault(); try { this.canvas.setPointerCapture(e.pointerId); } catch { /* fine */ }
    const p = this.local(e); this.ptrs.set(e.pointerId, p); this.shiftDown = e.shiftKey;
    if (this.ptrs.size === 2) { // pinch: a second finger cancels the stroke (and undoes what it drew), then zoom/pan only
      if (this.pending) { clearTimeout(this.pending.t); this.pending = null; }
      this.cancelStroke(); this.gesture = true;
      const [a, b] = [...this.ptrs.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, z: this.cam.z };
      return;
    }
    if (this.ptrs.size > 2) return;
    if (e.pointerType === 'touch') {
      // touch: wait ~80 ms or a few px of movement, so a two-finger gesture never paints or places
      if (this.gesture || performance.now() - this.pinchEnd < 250) return; // stray tap right after a pinch
      this.pending = { id: e.pointerId, p, btn: e.button, t: setTimeout(() => this.firePending(), 80) };
      return;
    }
    this.strokeUndo = this.model.undoStack.length;
    this.begin(p, e.button);
  }
  /** start the touch stroke that was held back, then catch it up to where the finger is now */
  firePending() {
    const q = this.pending; if (!q) return; this.pending = null; clearTimeout(q.t);
    if (this.ptrs.size !== 1 || !this.ptrs.has(q.id)) return;
    this.strokeUndo = this.model.undoStack.length;
    this.begin(q.p, q.btn);
    const now = this.ptrs.get(q.id)!; if (now.x !== q.p.x || now.y !== q.p.y) this.moveStroke(q.id, now);
  }
  cancelStroke() {
    if (!this.stroke) return;
    this.stroke = null;
    if (this.model.rollbackTo(this.strokeUndo)) { this.overlayDirty = true; this.paintDirty = true; this.refresh(); }
  }
  begin(p: { x: number; y: number }, button: number) {
    const c = this.toCell(p.x, p.y), m = this.model;
    const panBtn = button === 1 || button === 2 || this.spaceDown;
    if (this.linkTel && !panBtn && this.tool !== 'pan') {
      const L = this.linkTel, have = (m.map.floors[L.tf]?.objects[L.ti]?.pads || []).some(([a, b, d]) => a === m.fi && b === c.x && d === c.y);
      m.push(); if (m.linkPad(L.tf, L.ti, m.fi, c.x, c.y, have)) { m.sel = L.tf === m.fi ? { kind: 'obj', i: L.ti } as any : null; m.changed(false); this.setStatus(have ? 'Pad unlinked.' : `Pad linked (${m.telPads(L.tf, L.ti).length} now).`); } else m.undoStack.pop();
      return;
    }
    if (panBtn || this.tool === 'pan') { this.stroke = { pan: true, x: p.x, y: p.y }; return; }
    const world0 = this.toWorld(p.x, p.y);
    if (this.active === 'props' && this.tool === 'place') {
      if (this.locked('props')) return;
      const hi = m.hitProp(world0.x, world0.y);
      if (hi >= 0) { m.sel = { kind: 'prop', i: hi }; m.multi = []; this.stroke = { gmove: true, w0: world0, start: m.groupStart(), pushed: false }; this.refresh(); return; }
      m.push(); m.placeProp(this.propKind, world0.x, world0.y, this.propSnap); for (let k = 0; k < this.stampTurn; k++) m.turnSel(1); m.changed(false); this.refresh(); return;
    }
    if (this.tool === 'select') {
      // Z: pick the top item under the pointer (props first), skipping hidden or locked layers
      // AE: grab a corner handle of the one selected prop to resize it (opposite corner stays put)
      // AS: the same for every single selected object (machines, box, wall buys, spawns, pads...), plus a rotation handle
      const g1 = m.group(), sb = g1.length === 1 ? this.selBox(g1[0]) : null;
      if (sb) {
        const { x: rx, y: ry, w, h, rot } = sb, cs = Math.cos(rot), sn = Math.sin(rot), tol = 12 / this.cam.z;
        const ry0 = -(h / 2 + 3 + 22 / this.cam.z), RX = rx - ry0 * sn, RY = ry + ry0 * cs;
        if (Math.hypot(world0.x - RX, world0.y - RY) <= tol) { this.stroke = { rotate: true, kind: g1[0].kind, i: g1[0].i, cx: rx, cy: ry, pushed: false, cell: !!sb.cell, q: 0 }; return; }
        for (const [hx, hy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const lx = hx * (w / 2 + 3), ly = hy * (h / 2 + 3), X = rx + lx * cs - ly * sn, Y = ry + lx * sn + ly * cs;
          if (Math.hypot(world0.x - X, world0.y - Y) <= tol) {
            const ax = -hx * w / 2, ay = -hy * h / 2;
            this.stroke = { resize: true, cell: !!sb.cell, kind: g1[0].kind, i: g1[0].i, hx, hy, rot, ax: rx + ax * cs - ay * sn, ay: ry + ax * sn + ay * cs, pushed: false };
            return;
          }
        }
      }
      const ph = this.vis.props && !this.lock.props ? m.hitProp(world0.x, world0.y) : -1;
      const oh = ph < 0 ? m.objAt(world0.x, world0.y) : -1;
      let hit: any = ph >= 0 ? { kind: 'prop', i: ph } : oh >= 0 ? { kind: 'obj', i: oh } : m.hitTest(c.x, c.y);
      const hl = this.selLayer(hit); if (hl && (this.lock[hl] || !this.vis[hl])) hit = null;
      if (hit) {
        const groupable = hit.kind === 'obj' || hit.kind === 'prop';
        if (this.shiftDown && groupable) { m.toggleSel(hit); this.refresh(); return; }
        if (!m.isSelected(hit.kind, hit.i)) { m.sel = hit; m.multi = []; } else m.sel = hit;
        this.stroke = groupable ? { gmove: true, w0: world0, start: m.groupStart(), pushed: false } : { move: true, cell: c, pushed: false };
        this.refresh(); return;
      }
      // empty space: marquee (Shift adds to the selection); a plain tap deselects
      this.stroke = { marquee: true, a: world0, b: world0, sx: p.x, sy: p.y, add: this.shiftDown };
      return;
    }
    const world = this.toWorld(p.x, p.y);
    if (this.locked(this.tool === 'place' ? (this.place === 'window' || this.place === 'door' || this.place === 'stairs' ? 'walls' : objLayer(this.place)) : this.layer === 'paint' ? 'textures' : 'walls')) return;
    if (this.layer === 'paint' && this.tool === 'paint') {
      this.beginPaintStroke(world, p);
      return;
    }
    if (this.tool === 'paint' || (this.tool === 'place' && (this.place === 'window' || this.place === 'door'))) {
      const code: PaintCode = this.tool === 'paint' ? (this.paintKind === 'eraser' ? 'walk' : this.paintCode) : this.place as PaintCode;
      m.push();
      if (this.tool === 'paint' && this.paintKind === 'fill') m.fillLogicWorld(world.x, world.y, code);
      else if (this.tool === 'paint' && this.paintKind === 'eyedrop') { const v = m.sampleLogicWorld(world.x, world.y); const hit = (Object.keys(CODE) as PaintCode[]).find(k => CODE[k] === v); if (hit) this.paintCode = hit; this.refresh(); return; }
      else if (this.tool === 'paint' && this.paintKind === 'rect') { this.stroke = { subrect: true, a: world, b: world, logic: true, code }; return; }
      else if (this.subBrush < 8 && this.tool === 'paint') { m.paintLogicWorld(world.x, world.y, this.subBrush, this.paintKind === 'eraser' ? 'walk' : code); this.stroke = { subpaint: true, last: world, logic: true, code: this.paintKind === 'eraser' ? 'walk' : code, changed: true, regroup: true }; }
      else { m.paint(c.x, c.y, code, this.brush); this.stroke = { paint: true, code, last: c, changed: true, regroup: true }; }
      this.overlayDirty = true; this.needsDraw = true;
      return;
    }
    if (this.tool === 'place') {
      if (this.place === 'stairs') this.stroke = { rect: true, a: c, b: c };
      else this.stroke = { tap: true, a: c, sx: p.x, sy: p.y };
    }
  }
  onMove(e: PointerEvent) {
    const p = this.local(e); this.shiftDown = e.shiftKey;
    if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, p);
    this.hover = this.toCell(p.x, p.y); this.needsDraw = true;
    if (this.pinch && this.ptrs.size >= 2) {
      const [a, b] = [...this.ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const before = this.toWorld(this.pinch.mx, this.pinch.my);
      this.cam.z = Math.max(0.05, Math.min(6, this.pinch.z * d / Math.max(1, this.pinch.d)));
      const after = this.toWorld(mx, my); this.cam.x += before.x - after.x; this.cam.y += before.y - after.y;
      this.pinch.mx = mx; this.pinch.my = my; return;
    }
    if (this.pending && this.pending.id === e.pointerId && Math.hypot(p.x - this.pending.p.x, p.y - this.pending.p.y) > 6) this.firePending();
    this.moveStroke(e.pointerId, p);
  }
  moveStroke(id: number, p: { x: number; y: number }) {
    const s = this.stroke; if (!s || !this.ptrs.has(id)) return;
    const c = this.toCell(p.x, p.y), m = this.model;
    if (s.pan) { this.cam.x -= (p.x - s.x) / this.cam.z; this.cam.y -= (p.y - s.y) / this.cam.z; s.x = p.x; s.y = p.y; }
    else if (s.paint) { if (c.x !== s.last.x || c.y !== s.last.y) { m.paintLine(s.last, c, s.code, this.brush); s.last = c; this.overlayDirty = true; } }
    else if (s.subpaint) {
      const w = this.toWorld(p.x, p.y);
      if (s.logic) m.paintLogicWorld(w.x, w.y, this.subBrush, s.code);
      else m.paintTexWorld(w.x, w.y, this.subBrush, s.tex);
      s.last = w; this.overlayDirty = true; this.paintDirty = true;
    } else if (s.subrect) s.b = this.toWorld(p.x, p.y);

    else if (s.resize) {
      const w = this.toWorld(p.x, p.y);
      if (!s.pushed) { m.push(); s.pushed = true; }
      if (s.cell) m.resizeCells(s.kind, s.i, s.ax, s.ay, w.x, w.y);
      else if (s.kind === 'obj') m.resizeObj(s.i, s.ax, s.ay, s.hx, s.hy, s.rot, w.x, w.y, this.shiftDown);
      else m.resizeProp(s.i, s.ax, s.ay, s.hx, s.hy, s.rot, w.x, w.y, this.shiftDown);
      s.changed = true; this.overlayDirty = true; this.needsDraw = true;
    }
    else if (s.rotate) { // AS: rotation handle; 15° steps unless the item's Snap rotation is off (or Shift)
      const w = this.toWorld(p.x, p.y), it: any = s.cell ? m.cellItem(s.kind, s.i) : s.kind === 'obj' ? m.floor().objects[s.i] : (m.floor().props || [])[s.i]; if (!it) return;
      if (!s.pushed) { m.push(); s.pushed = true; }
      let a = Math.atan2(w.y - s.cy, w.x - s.cx) + Math.PI / 2;
      if (s.cell) { const q = Math.round(a / (Math.PI / 2)); if (q !== s.q) { m.turnCells(s.kind, s.i, q - s.q); s.q = q; s.changed = true; this.overlayDirty = true; this.needsDraw = true; } return; } // painted cells: 90° turns
      if (it.snapRot !== false && !this.shiftDown) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      m.rotateTo(s.kind, s.i, a); s.changed = true; this.overlayDirty = true; this.needsDraw = true;
    }
    else if (s.gmove) {
      const w = this.toWorld(p.x, p.y), dx = w.x - s.w0.x, dy = w.y - s.w0.y;
      if (!s.pushed && Math.hypot(dx, dy) * this.cam.z < 4) return;
      if (!s.pushed) { m.push(); s.pushed = true; }
      const free = this.shiftDown || (s.start.length > 0 && s.start.every((q: any) => ((q.kind === 'obj' ? m.floor().objects[q.i] : (m.floor().props || [])[q.i]) as any)?.snapGrid === false));
      if (m.dragGroup(s.start, dx, dy, free)) { s.changed = true; this.overlayDirty = true; }
    } else if (s.marquee) s.b = this.toWorld(p.x, p.y);
    else if (s.move) {
      const dx = c.x - s.cell.x, dy = c.y - s.cell.y;
      if (dx || dy) { if (!s.pushed) { m.push(); s.pushed = true; } if (m.moveSel(dx, dy)) { s.cell = c; this.overlayDirty = true; s.changed = true; } }
    } else if (s.rect) s.b = c;
  }
  onUp(e: PointerEvent) {
    const p = this.local(e);
    if (this.pending && this.pending.id === e.pointerId) this.firePending(); // a quick tap still places / paints
    this.ptrs.delete(e.pointerId);
    if (this.gesture && this.ptrs.size === 0) { this.gesture = false; this.pinchEnd = performance.now(); }
    if (this.pinch) { if (this.ptrs.size < 2) this.pinch = null; this.stroke = null; return; }
    if (this.gesture) { this.stroke = null; return; }
    const s = this.stroke; this.stroke = null; if (!s) return;
    const m = this.model;
    if (s.marquee) {
      if (Math.hypot(p.x - s.sx, p.y - s.sy) < 6) { if (!s.add) { m.sel = null; m.multi = []; } this.refresh(); return; }
      const okObj = (t: string) => { const L = objLayer(t); return this.vis[L] && !this.lock[L]; };
      let list = m.inRect(s.a.x, s.a.y, s.b.x, s.b.y, okObj, this.vis.props && !this.lock.props);
      if (s.add) { const old = m.group().filter(q => q.kind === 'obj' || q.kind === 'prop') as any[]; list = [...old, ...list.filter(q => !old.some(o => o.kind === q.kind && o.i === q.i))]; }
      m.setGroup(list); this.setStatus(list.length ? `${list.length} selected. Drag to move, arrows nudge, Ctrl+D duplicates, Delete removes.` : 'Nothing there to select.'); this.refresh(); return;
    }
    if (s.gmove || s.resize || s.rotate) { if (s.changed) m.changed(false); else if (s.pushed) m.undoStack.pop(); return; }
    else if (s.subrect) {
      m.push();
      if (s.logic) m.rectLogicWorld(s.a.x, s.a.y, s.b.x, s.b.y, s.code);
      else m.rectTexWorld(s.a.x, s.a.y, s.b.x, s.b.y, s.tex);
      m.changed(s.logic);
    }
    else if (s.subpaint) m.changed(!!s.logic);
    else if (s.paint) {
      m.changed(true);
      if (this.tool === 'place') { const list = s.code === 'window' ? m.floor().windows : m.floor().doors, i = list.findIndex(w => w.cells.some(q => q[0] === s.last.x && q[1] === s.last.y)); if (i >= 0) { m.sel = { kind: s.code as any, i }; this.refresh(); } }
    }
    else if (s.move && s.changed) m.changed(false);
    else if (s.rect) { m.push(); m.placeStairs(s.a.x, s.a.y, s.b.x, s.b.y); m.changed(false); }
    else if (s.tap && Math.hypot(p.x - s.sx, p.y - s.sy) < 10) {
      let t = this.place as string, at: { x: number; y: number } | null = s.a; const extra: any = {};
      if (t === 'turret') { t = 'trap'; extra.kind = 'turret'; extra.span = 1; extra.cost = TURRET_COST; }
      if (WALL_BUYS.has(t)) { const w = this.toWorld(p.x, p.y); at = m.wallSpot(s.a.x, s.a.y, w.x, w.y); if (!at) { this.setStatus('Wall-buys go on a wall: tap a wall, or a floor cell right next to one.', true); return; } }
      if (this.stampTurn && t !== 'trap') extra.turn = this.stampTurn;
      m.push(); if (m.placeObject(t as ObjType, at!.x, at!.y, extra) >= 0) { m.changed(false); this.refresh(); } else m.undoStack.pop();
    }
  }
  onWheel(e: WheelEvent) { e.preventDefault(); const p = this.local(e); this.zoomAt(p.x, p.y, Math.pow(1.0015, -e.deltaY)); }
  onKey(e: KeyboardEvent, down: boolean) {
    if (this.root.classList.contains('hidden')) return;
    const tag = (e.target as HTMLElement).tagName; if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === ' ') { this.spaceDown = down; e.preventDefault(); return; }
    if (!down) return;
    if (e.key === 'Tab') { e.preventDefault(); this.swapEdLayer(); return; }

    const m = this.model, k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? m.redo() : m.undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); m.redo(); return; }
    if ((k === 'delete' || k === 'backspace') && m.sel) { m.push(); m.deleteGroup(); m.changed(true); return; }
    if (mod && k === 'd') { e.preventDefault(); if (m.sel) { m.push(); if (m.duplicateGroup()) m.changed(false); else m.undoStack.pop(); } return; }
    if (k === 'escape') { this.linkTel = null; this.refresh(); return; }
    if (k === 'r' && !mod) { this.turn(e.shiftKey ? -1 : 1); return; }
    if (!mod && !e.altKey && PS_KEYS[k]) { this.setPs(PS_KEYS[k]); return; }
    if (k === '[' || k === ']') { const order = [1, 2, 4, 8], i = order.indexOf(this.subBrush); if (this.subBrush === 8 && k === ']' && this.layer === 'logic') this.brush = Math.min(5, this.brush + 1); else if (this.subBrush === 8 && k === '[' && this.brush > 1) this.brush--; else this.subBrush = order[Math.max(0, Math.min(3, i + (k === ']' ? 1 : -1)))]; this.refresh(); return; }
    const arrows: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (arrows[k] && m.sel) { e.preventDefault(); m.push(); if (m.nudge(arrows[k][0], arrows[k][1], e.shiftKey)) m.changed(false); else m.undoStack.pop(); return; }
    const num = +k; if (num >= 1 && num <= PAINT_CODES.length && !mod) { this.tool = 'paint'; this.paintCode = PAINT_CODES[num - 1]; this.refresh(); }
  }

  // ---------- drawing ----------
  loop() { this.raf = requestAnimationFrame(() => this.loop()); if (this.needsDraw) { this.needsDraw = false; this.draw(); } }
  bgImage(src: string | null): HTMLImageElement | null {
    if (!src) return null;
    if (!this.bgCache.has(src)) { this.bgCache.set(src, null); const im = new Image(); im.onload = () => { this.bgCache.set(src, im); this.needsDraw = true; }; im.src = src; }
    return this.bgCache.get(src) || null;
  }
  buildOverlay() {
    const m = this.model, f = m.floor(), leg = legendOf(m.map), o = this.overlay;
    o.width = f.cols; o.height = f.rows; const x = o.getContext('2d')!, im = x.createImageData(f.cols, f.rows);
    const rgb: Record<number, [number, number, number]> = {}; CLASSES.forEach(k => { rgb[CODE[k]] = hexRgb((leg as any)[k]); });
    for (let i = 0; i < f.cells.length; i++) { const q = rgb[f.cells[i]]; if (!q) continue; im.data[i * 4] = q[0]; im.data[i * 4 + 1] = q[1]; im.data[i * 4 + 2] = q[2]; im.data[i * 4 + 3] = f.cells[i] === CODE.invis ? 90 : 255; } // AA: Invisiwall = pale translucent mask
    x.putImageData(im, 0, 0); this.overlayDirty = false;
  }
  draw() {
    this.placeHandles();
    const c = this.ctx, m = this.model, f = m.floor(), { W, H, dpr } = this.view(), z = this.cam.z;
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#15191a'; c.fillRect(0, 0, W, H);
    c.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - this.cam.x * z), dpr * (H / 2 - this.cam.y * z));
    const MW = f.cols * C, MH = f.rows * C;
    const bg = this.bgImage(f.bg);
    c.fillStyle = '#2b2f2c'; c.fillRect(0, 0, MW, MH);
    if (bg) { const r = f.bgRect; if (r) c.drawImage(bg, r[0] * C, r[1] * C, r[2] * C, r[3] * C); else c.drawImage(bg, 0, 0, MW, MH); }
    if (this.overlayDirty) this.buildOverlay();
    if (this.vis.textures) this.drawPaint(c, 0, 0, MW, MH);
    c.imageSmoothingEnabled = false;
    c.globalAlpha = this.layer === 'paint' ? this.overlayAlpha * 0.4 : this.overlayAlpha;
    if (this.vis.walls) c.drawImage(this.overlay, 0, 0, MW, MH); c.globalAlpha = 1; c.imageSmoothingEnabled = true;
    if (this.showGrid && z * C >= 10) {
      c.strokeStyle = 'rgba(255,255,255,0.08)'; c.lineWidth = 1 / z; c.beginPath();
      for (let x = 0; x <= f.cols; x++) { c.moveTo(x * C, 0); c.lineTo(x * C, MH); }
      for (let y = 0; y <= f.rows; y++) { c.moveTo(0, y * C); c.lineTo(MW, y * C); }
      c.stroke();
    }
    c.strokeStyle = '#ffffff55'; c.lineWidth = 2 / z; c.strokeRect(0, 0, MW, MH);
    const label = (t: string, x: number, y: number, size = 13, color = '#fff') => { c.font = `bold ${size / Math.max(0.6, z)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3 / Math.max(0.6, z); c.strokeStyle = '#000'; c.strokeText(t, x, y); c.fillStyle = color; c.fillText(t, x, y); };
    const arrow = (x0: number, y0: number, x1: number, y1: number, color: string, w = 3) => {
      const a = Math.atan2(y1 - y0, x1 - x0), h = 10; c.strokeStyle = color; c.fillStyle = color; c.lineWidth = w;
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - Math.cos(a - 0.5) * h, y1 - Math.sin(a - 0.5) * h); c.lineTo(x1 - Math.cos(a + 0.5) * h, y1 - Math.sin(a + 0.5) * h); c.closePath(); c.fill();
    };
    // windows: arrow from outside toward the window = the way zombies come in
    if (this.vis.walls) f.windows.forEach(w => { const bb = bbox(w.cells), cx = (bb.x + bb.w / 2) * C, cy = (bb.y + bb.h / 2) * C, [vx, vy] = DIRV[w.dir]; arrow(cx + vx * C * 1.6, cy + vy * C * 1.6, cx + vx * C * 0.55, cy + vy * C * 0.55, '#7dff7d'); });
    // doors: price, name, linked areas
    const links = m.doorLinks();
    if (this.vis.walls) f.doors.forEach((d, i) => { const bb = bbox(d.cells), cx = (bb.x + bb.w / 2) * C, cy = (bb.y + bb.h / 2) * C; label(d.power ? '⚡ power' : ('$' + d.cost), cx, cy - 7, 12, d.power ? '#9fd0e8' : undefined); label((links[i] || []).join(' ↔ '), cx, cy + 9, 9, '#bcd'); });
    // stairs (this floor's, and landings of stairs from other floors)
    if (this.vis.walls) m.map.floors.forEach((g, gi) => g.stairs.forEach(s => {
      const mine = gi === m.fi, landing = s.to === m.fi && gi !== m.fi; if (!mine && !landing) return;
      const x = s.x * C, y = s.y * C, w = s.w * C, h = s.h * C, v = DIRV[s.dir];
      c.setLineDash(mine ? [] : [6, 5]); c.strokeStyle = '#ffe27a'; c.lineWidth = 3 / z; c.strokeRect(x, y, w, h); c.setLineDash([]);
      const cx = x + w / 2, cy = y + h / 2, len = (v[0] ? w : h) * 0.4;
      arrow(cx - v[0] * len, cy - v[1] * len, cx + v[0] * len, cy + v[1] * len, '#ffe27a', 3);
      c.strokeStyle = '#ff9a3c'; c.lineWidth = 2; c.beginPath(); if (v[0]) { c.moveTo(cx, y); c.lineTo(cx, y + h); } else { c.moveTo(x, cy); c.lineTo(x + w, cy); } c.stroke();
      label(mine ? (s.to === gi ? 'same room' : `to ${s.to + 1}. ${m.map.floors[s.to]?.name ?? '?'}`) : `from ${gi + 1}. ${g.name}`, cx, y - 9, 11, '#ffe27a');
    }));
    // teleporter → link pad lines (W)
    if (this.vis.machines) f.objects.forEach((o, i) => {
      if (o.t !== 'tel') return;
      const sel = (m.sel && m.sel.kind === 'obj' && m.sel.i === i) || (this.linkTel && this.linkTel.tf === m.fi && this.linkTel.ti === i);
      const tx = (o.x + 0.5) * C, ty = (o.y + 0.5) * C;
      c.setLineDash(o.pads && o.pads.length ? [] : [8 / z, 6 / z]); c.strokeStyle = sel ? '#c8a0e8' : '#c8a0e866'; c.lineWidth = (sel ? 3 : 2) / z;
      m.telPads(m.fi, i).forEach(([pf, px, py], k) => {
        if (pf !== m.fi) { label(`pad ${k + 1} on floor ${pf + 1}`, tx, ty - 30 - k * 12, 10, '#e0c8ff'); return; }
        c.beginPath(); c.moveTo(tx, ty); c.lineTo((px + 0.5) * C, (py + 0.5) * C); c.stroke();
        label(String(k + 1), (px + 0.5) * C, py * C - 4, 11, '#e0c8ff');
      });
      c.setLineDash([]);
    });
    // objects
    for (const o of f.objects) {
      if (!this.vis[objLayer(o.t)]) continue;
      const [col, ch] = OBJ_LOOK[o.t] || ['#888', '•'], x = o.x * C, y = o.y * C, ly = y + C + 6 + (o.x % 2) * 12;
      const a = this.art(this.artKey(o.t === 'trap' && o.kind === 'turret' ? 'turret' : o.t, o));
      if (a) {
        const sz = o.t === 'bench' ? C * 1.3 : C, k = o.t === 'crate' ? Math.min(2 * C / a.sw, C / a.sh) : Math.min(sz / a.sw, sz / a.sh); // AC: 1x2 box
        const ob = objBox(o, C), kx = k * ob.w / ob.bw, ky = k * ob.h / ob.bh; // AS: sized + turned + off-grid
        c.save(); c.translate(ob.x, ob.y); c.rotate(ob.rot);
        if (o.t === 'pit') c.globalAlpha = 0.6;
        c.drawImage(a.im, a.sx, a.sy, a.sw, a.sh, -a.sw * kx / 2, -a.sh * ky / 2, a.sw * kx, a.sh * ky); c.restore();
        if (o.t === 'zspawn' || o.t === 'pspawn') { c.strokeStyle = col; c.lineWidth = 2 / z; c.strokeRect(x + 2, y + 2, C - 4, C - 4); }
      } else {
        c.save(); c.translate(x + C / 2, y + C / 2); c.rotate((o.turn || 0) * Math.PI / 4);
        c.fillStyle = col; c.fillRect(-C / 2 + 5, -C / 2 + 5, C - 10, C - 10); c.strokeStyle = '#000'; c.lineWidth = 2 / z; c.strokeRect(-C / 2 + 5, -C / 2 + 5, C - 10, C - 10); c.restore();
        label(ch, x + C / 2, y + C / 2, 16);
      }
      if (o.t === 'gun') label(`${WEAPONS[o.weapon || '']?.name ?? '?'} $${o.cost}`, x + C / 2, ly, 10, '#ffe9c7');
      else if (o.t === 'perk') label(`${PERKS[o.perk || '']?.name ?? '?'} $${o.cost}${o.power ? ' ⚡' : ''}`, x + C / 2, ly, 10, '#ffe9c7');
      else if (o.t === 'bench') label(`Pack-a-Lunch $${o.cost}${o.power ? ' ⚡' : ''}`, x + C / 2, ly, 10, '#ffe9c7');
      else if (o.t === 'power' && o.cost) label('$' + o.cost, x + C / 2, ly, 10, '#ffe9c7');
      else if (o.t === 'egg') label('Meteor-wright', x + C / 2, ly, 10, '#d8ff90');
      else if (o.t === 'trap') label((o.kind === 'turret' ? 'Turret $' : o.kind === 'fire' ? 'Fire trap $' : 'Trap $') + (o.cost || (o.kind === 'turret' ? 1500 : 1000)), x + C / 2, ly, 10, '#b8ecff');
      else if (o.t === 'pad') label('Lobby pad', x + C / 2, ly, 10, '#b8ecff');
      else if (o.t === 'tel') label('Stage teleporter', x + C / 2, ly, 10, '#e0c8ff');
    }
    // props
    if (this.vis.props) for (const pr of f.props || []) {
      const d = PROP_DEFS[pr.kind]; if (!d) continue;
      const { w, h, rot } = propSize(pr);
      const pd = propDims(pr), pa = this.propArtFor(pr.kind, faceOf(pr), pd.uw, pd.uh);
      if (pa) {
        c.save(); c.translate(pr.x, pr.y); c.rotate(propArtRot(pr)); c.globalAlpha = d.group === 'overlay' ? 0.55 : 1;
        c.drawImage(pa.canvas, -pa.fw / 2 - pa.ox, -pa.fh / 2 - pa.oy, pa.canvas.width / 2, pa.canvas.height / 2); c.restore();
        if (propCoverOf(pr) !== 'none') { c.save(); c.translate(pr.x, pr.y); c.rotate(rot); c.strokeStyle = propCoverOf(pr) === 'low' ? '#c8a05066' : '#e8e0c066'; c.lineWidth = 1.5 / z; c.strokeRect(-w / 2, -h / 2, w, h); c.restore(); }
        continue;
      }
      { const a = this.art('prop:' + pr.kind); if (a) { c.save(); c.translate(pr.x, pr.y); c.rotate(rot); c.drawImage(a.im, -w / 2, -h / 2, w, h); c.restore(); continue; } }
      c.save(); c.translate(pr.x, pr.y); c.rotate(rot);
      const alpha = (d.group === 'overlay') ? 0.45 : (d.group === 'decor' ? 0.8 : 0.95);
      c.globalAlpha = alpha;
      c.fillStyle = '#' + d.color.toString(16).padStart(6, '0');
      c.fillRect(-w/2, -h/2, w, h);
      c.globalAlpha = 1;
      c.strokeStyle = propCoverOf(pr) === 'none' ? '#888' : (propCoverOf(pr) === 'low' ? '#c8a050' : '#e8e0c0');
      c.lineWidth = 2 / z; c.strokeRect(-w/2, -h/2, w, h);
      c.restore();
    }
    // selection
    // Z: outline + corner handles on every selected item
    const hs = 7 / z, box = (x: number, y: number, w: number, h: number, rot = 0, cx = x + w / 2, cy = y + h / 2) => {
      c.save(); c.translate(cx, cy); c.rotate(rot);
      c.strokeStyle = '#4fd1ff'; c.lineWidth = 2.5 / z; c.setLineDash([8 / z, 5 / z]); c.strokeRect(-w / 2, -h / 2, w, h); c.setLineDash([]);
      c.fillStyle = '#ffffff'; c.strokeStyle = '#1a6fa0'; c.lineWidth = 1.5 / z;
      for (const [hx, hy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.fillRect(hx * w / 2 - hs / 2, hy * h / 2 - hs / 2, hs, hs); c.strokeRect(hx * w / 2 - hs / 2, hy * h / 2 - hs / 2, hs, hs); }
      c.restore();
    };
    for (const q of m.group()) {
      const it = q.kind === 'prop' ? (f.props || [])[q.i] : q.kind === 'obj' ? f.objects[q.i] : q.kind === 'window' ? f.windows[q.i] : q.kind === 'door' ? f.doors[q.i] : f.stairs[q.i];
      if (!it) continue;
      const sbq = this.selBox(q);
      if (sbq) {
        const b = sbq; box(0, 0, b.w + 6, b.h + 6, b.rot, b.x, b.y);
        if (m.group().length === 1) { // AS: rotation handle above the box
          c.save(); c.translate(b.x, b.y); c.rotate(b.rot); const ty = -(b.h / 2 + 3 + 22 / z);
          c.strokeStyle = '#4fd1ff'; c.lineWidth = 1.5 / z; c.beginPath(); c.moveTo(0, -(b.h / 2 + 3)); c.lineTo(0, ty); c.stroke();
          c.fillStyle = '#ffe27a'; c.strokeStyle = '#1a6fa0'; c.beginPath(); c.arc(0, ty, 6 / z, 0, 7); c.fill(); c.stroke(); c.restore();
        }
      }
      else if (q.kind === 'stairs') box((it as any).x * C - 3, (it as any).y * C - 3, (it as any).w * C + 6, (it as any).h * C + 6);
      else { const bb = bbox((it as any).cells); box(bb.x * C - 3, bb.y * C - 3, bb.w * C + 6, bb.h * C + 6); }
    }
    if (this.stroke && this.stroke.marquee) { const a = this.stroke.a, b = this.stroke.b; c.fillStyle = '#4fd1ff22'; c.strokeStyle = '#4fd1ff'; c.lineWidth = 1.5 / z; c.setLineDash([6 / z, 4 / z]); c.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); c.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)); c.setLineDash([]); }
    // brush outline / stairs rectangle
    if (this.stroke && this.stroke.rect) { const a = this.stroke.a, b = this.stroke.b; c.strokeStyle = '#ffe27a'; c.lineWidth = 2 / z; c.strokeRect(Math.min(a.x, b.x) * C, Math.min(a.y, b.y) * C, (Math.abs(b.x - a.x) + 1) * C, (Math.abs(b.y - a.y) + 1) * C); }
    else if (this.hover && (this.tool === 'paint' || (this.tool === 'place' && (this.place === 'window' || this.place === 'door')))) { const r = this.brush - 1; c.strokeStyle = '#ffffffaa'; c.lineWidth = 2 / z; c.strokeRect((this.hover.x - r) * C, (this.hover.y - r) * C, (r * 2 + 1) * C, (r * 2 + 1) * C); }
    else if (this.hover && this.tool === 'place') { c.strokeStyle = '#ffffff88'; c.lineWidth = 2 / z; c.strokeRect(this.hover.x * C, this.hover.y * C, C, C); }
  }

  drawPaint(c: CanvasRenderingContext2D, _x: number, _y: number, _MW: number, _MH: number) {
    const m = this.model, f = m.floor(), paint = f.paintSub, texs = m.textures();
    if (!paint || !paint.some(v => v) || !texs.length) return;
    const byId = new Map(texs.map(t => [t.id, t]));
    const k = C, sub = C / SUB, N = SUB * SUB;
    c.imageSmoothingEnabled = false;
    c.globalAlpha = this.layer === 'logic' ? 0.45 : 1;
    // Same layout and texture slicing as the game (floorArt): each 8x8 block is one cell, and a
    // sub-cell shows its own slice of the texture, so painting looks like the texture, not bars.
    const blit = (id: number, X: number, Y: number, W: number) => {
      const tex = byId.get(id); if (!tex) return;
      const im = this.bgImage(this.texUrl(tex.src)); if (!im) return;
      const sw = tex.sw || im.width, sh = tex.sh || im.height, r = Math.max(1, tex.rep || 1), cw = sw / r, ch = sh / r;
      const u = ((X / k) % r + r) % r, v = ((Y / k) % r + r) % r;
      c.drawImage(im, (tex.sx || 0) + u * cw, (tex.sy || 0) + v * ch, cw * (W / k), ch * (W / k), X, Y, W + 0.2, W + 0.2);
    };
    for (let cy = 0; cy < f.rows; cy++) for (let cx = 0; cx < f.cols; cx++) {
      const i0 = subI(f.cols, cx, cy, 0, 0), same = paint[i0];
      let uniform = true; for (let q = 1; q < N; q++) if (paint[i0 + q] !== same) { uniform = false; break; }
      if (uniform) { if (same) blit(same, cx * k, cy * k, k); continue; }
      for (let sy = 0; sy < SUB; sy++) for (let sx = 0; sx < SUB; sx++) { const id = paint[i0 + sy * SUB + sx]; if (id) blit(id, cx * k + sx * sub, cy * k + sy * sub, sub); }
    }
    c.globalAlpha = 1;
  }
  swapEdLayer() {
    const r = swapLayer(this.layer, this.tool, this.layerTool);
    this.layer = r.layer; this.tool = r.tool; this.layerTool = r.mem;
    this.active = this.layer === 'paint' ? 'textures' : (this.active === 'textures' ? 'walls' : this.active);
    this.refresh();
  }
  beginPaintStroke(world: { x: number; y: number }, _p: { x: number; y: number }) {
    const m = this.model, kind = this.paintKind, id = kind === 'eraser' ? 0 : this.texId;
    if (kind === 'eyedrop') {
      const v = m.sampleTexWorld(world.x, world.y); if (v) this.texId = v; this.refresh(); return;
    }
    m.push();
    if (kind === 'fill') m.fillTexWorld(world.x, world.y, id);
    else if (kind === 'rect') { this.stroke = { subrect: true, a: world, b: world, logic: false, tex: id }; return; }
    else { m.paintTexWorld(world.x, world.y, this.subBrush, id); this.stroke = { subpaint: true, last: world, logic: false, tex: id, changed: true }; }
    this.paintDirty = true; this.needsDraw = true;
  }
  texUrl(src: string) {
    if (!src) return src;
    if (src.startsWith('data:') || /^https?:/i.test(src)) return src;
    const base = (import.meta as any).env?.BASE_URL || './';
    return base + src.replace(/^\.\//, '');
  }
  renderTexPanel() {
    const m = this.model, s = this.side;
    s.appendChild(el('p', { class: 'hint', text: 'Pick a tile and paint it on the PAINT layer. The Starter Pack is built in. Upload a sheet and slice it into tiles with a grid or by drawing a box.' }));
    if (this.layer !== 'paint') s.appendChild(el('button', { class: 'go', text: 'Switch to PAINT layer', onclick: () => { if (this.layer !== 'paint') this.swapEdLayer(); } }));
    if (!m.textures().length) STARTER_TEXTURES.forEach(t => m.addTexture(t));
    if (this.crop) { this.renderCropPicker(); return; }
    const list = m.textures();
    const groups: Record<string, typeof list> = {};
    for (const tex of list) {
      const g = (tex.src.includes('walls') ? 'Walls' : tex.src.includes('details') ? 'Details' : tex.src.startsWith('data:') ? 'Uploaded' : 'Floors');
      (groups[g] || (groups[g] = [])).push(tex);
    }
    for (const [title, tiles] of Object.entries(groups)) {
      const grid = el('div', { class: 'tex-grid' });
      for (const tex of tiles) {
        const cv = document.createElement('canvas'); cv.width = 48; cv.height = 48;
        const im = new Image();
        im.onload = () => { const x = cv.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(im, tex.sx || 0, tex.sy || 0, tex.sw || im.width, tex.sh || im.height, 0, 0, 48, 48); };
        im.src = this.texUrl(tex.src);
        const b = el('button', { class: this.texId === tex.id ? 'on' : '', onclick: () => { this.texId = tex.id; this.layer = 'paint'; this.tool = 'paint'; this.refresh(); } }, [cv, tex.name]);
        grid.appendChild(b);
      }
      s.appendChild(el('h4', { text: title }));
      s.appendChild(grid);
    }
    s.appendChild(el('button', { id: 'ed-upload-tex', text: 'Upload a texture PNG', onclick: () => this.uploadTex() }));
    const sel = list.find(t => t.id === this.texId);
    if (sel) s.appendChild(el('button', { id: 'ed-crop-tex', text: 'Crop / slice this sheet', onclick: () => this.openCrop(sel.src, sel.name.replace(/\s+\d+$/, '') || sel.name, sel.id) }));
    s.appendChild(el('p', { class: 'hint', text: 'Uploaded pictures are saved with the map and on this device. After upload you can slice a sheet into tiles.' }));
  }
  openCrop(src: string, name: string, texId?: number) {
    const im = new Image();
    im.onload = () => { this.crop = { src, name, mode: 'grid', tile: 64, imgW: im.width, imgH: im.height, drag: null, texId }; this.sideTab = 'tex'; this.refresh(); };
    im.onerror = () => this.setStatus('Could not open that picture to crop.', true);
    im.src = this.texUrl(src);
  }
  renderCropPicker() {
    const c = this.crop!, s = this.side, m = this.model;
    s.appendChild(el('h4', { text: 'Slice "' + c.name + '"' }));
    s.appendChild(el('p', { class: 'hint', text: 'Grid cuts the sheet into equal squares. Draw a box to pick one tile by hand.' }));
    s.appendChild(el('div', { class: 'chips' }, [
      el('button', { class: 'chip' + (c.mode === 'grid' ? ' on' : ''), text: 'Grid slice', onclick: () => { c.mode = 'grid'; this.refresh(); } }),
      el('button', { class: 'chip' + (c.mode === 'manual' ? ' on' : ''), text: 'Draw a box', onclick: () => { c.mode = 'manual'; this.refresh(); } })
    ]));
    if (c.mode === 'grid') {
      const inp = el('input', { type: 'number', min: '4', max: '512', value: String(c.tile), id: 'ed-tile-size' }) as HTMLInputElement;
      inp.onchange = () => { c.tile = Math.max(4, +inp.value || 64); this.refresh(); };
      s.appendChild(el('label', { class: 'fld' }, ['Tile size (pixels)', inp]));
      const n = gridSlices(c.imgW, c.imgH, c.tile).length;
      s.appendChild(el('p', { class: 'hint', text: n + ' tile' + (n === 1 ? '' : 's') + ' at ' + c.tile + '×' + c.tile + '.' }));
      s.appendChild(el('button', { class: 'go', id: 'ed-slice-grid', text: 'Slice into tiles', onclick: () => this.applyGridSlice() }));
    } else {
      s.appendChild(el('p', { class: 'hint', text: 'Drag on the picture to draw the tile, then add it.' }));
      s.appendChild(el('button', { class: 'go', id: 'ed-add-crop', text: 'Add this tile', onclick: () => this.applyManualCrop(), ...((!c.drag) ? { disabled: true } : {}) }));
    }
    const cv = document.createElement('canvas');
    cv.className = 'crop-canvas'; cv.id = 'ed-crop-canvas';
    const maxW = Math.max(200, (this.side.clientWidth || 300) - 20);
    const scale = Math.min(1, maxW / Math.max(1, c.imgW));
    cv.width = Math.max(1, Math.round(c.imgW * scale)); cv.height = Math.max(1, Math.round(c.imgH * scale));
    const im = new Image();
    im.onload = () => this.paintCropCanvas(cv, im, scale);
    im.src = this.texUrl(c.src);
    if (c.mode === 'manual') this.bindCropDrag(cv, scale);
    s.appendChild(cv);
    s.appendChild(el('button', { text: 'Done', onclick: () => { this.crop = null; this.refresh(); } }));
  }
  paintCropCanvas(cv: HTMLCanvasElement, im: HTMLImageElement, scale: number) {
    const c = this.crop; if (!c) return;
    const x = cv.getContext('2d')!;
    x.imageSmoothingEnabled = false;
    x.drawImage(im, 0, 0, cv.width, cv.height);
    x.strokeStyle = '#9be26a'; x.lineWidth = 1;
    if (c.mode === 'grid') {
      const t = c.tile * scale;
      for (let px = t; px < cv.width; px += t) { x.beginPath(); x.moveTo(px + 0.5, 0); x.lineTo(px + 0.5, cv.height); x.stroke(); }
      for (let py = t; py < cv.height; py += t) { x.beginPath(); x.moveTo(0, py + 0.5); x.lineTo(cv.width, py + 0.5); x.stroke(); }
    } else if (c.drag) {
      const r = manualRect(c.drag.x0, c.drag.y0, c.drag.x1, c.drag.y1, c.imgW, c.imgH);
      if (r) { x.strokeStyle = '#ffe27a'; x.lineWidth = 2; x.strokeRect(r.sx * scale, r.sy * scale, r.sw * scale, r.sh * scale); }
    }
  }
  bindCropDrag(cv: HTMLCanvasElement, scale: number) {
    const local = (e: PointerEvent) => {
      const b = cv.getBoundingClientRect();
      return canvasToImage(e.clientX - b.left, e.clientY - b.top, b.width, b.height, this.crop!.imgW, this.crop!.imgH);
    };
    cv.addEventListener('pointerdown', e => {
      if (!this.crop) return;
      cv.setPointerCapture(e.pointerId);
      const p = local(e); this.crop.drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y }; this.paintCropFromEvt(cv);
    });
    cv.addEventListener('pointermove', e => {
      if (!this.crop || !this.crop.drag || !(e.buttons & 1)) return;
      const p = local(e); this.crop.drag.x1 = p.x; this.crop.drag.y1 = p.y; this.paintCropFromEvt(cv);
    });
    cv.addEventListener('pointerup', () => { if (this.crop && this.crop.drag) this.refresh(); });
  }
  paintCropFromEvt(cv: HTMLCanvasElement) {
    const im = new Image();
    im.onload = () => this.paintCropCanvas(cv, im, cv.width / Math.max(1, this.crop!.imgW));
    im.src = this.texUrl(this.crop!.src);
  }
  applyGridSlice() {
    const c = this.crop, m = this.model; if (!c) return;
    const slices = gridSlices(c.imgW, c.imgH, c.tile);
    if (!slices.length) return this.setStatus('That tile size does not fit this picture.', true);
    m.push();
    const ids = m.addSlices(c.src, c.name, slices);
    if (ids.length) this.texId = ids[0];
    this.crop = null; this.layer = 'paint'; this.tool = 'paint';
    this.setStatus('Added ' + ids.length + ' tiles from "' + c.name + '".');
    m.changed(false);
  }
  applyManualCrop() {
    const c = this.crop, m = this.model; if (!c || !c.drag) return;
    const r = manualRect(c.drag.x0, c.drag.y0, c.drag.x1, c.drag.y1, c.imgW, c.imgH);
    if (!r) return;
    m.push();
    const id = m.nextTexId();
    m.addTexture({ id, name: (c.name + ' tile').slice(0, 40), src: c.src, ...r });
    this.texId = id;
    this.setStatus('Added a ' + r.sw + '×' + r.sh + ' tile.');
    m.changed(false);
    // stay in crop so more tiles can be added
    this.refresh();
  }
  async uploadTex() {
    const inp = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' }) as HTMLInputElement;
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      try {
        const d = await fileToDataURL(f);
        this.model.push();
        const id = this.model.nextTexId();
        this.model.addTexture({ id, name: d.name, src: d.src, sx: 0, sy: 0, sw: d.w, sh: d.h });
        this.texId = id;
        await putStored({ id: 'map-' + id, name: d.name, src: d.src, added: Date.now() });
        this.layer = 'paint'; this.tool = 'paint';
        this.setStatus('Added "' + d.name + '". Slice it if it is a sheet, or paint with it as-is.');
        this.model.changed(false);
        this.openCrop(d.src, d.name, id);
      } catch (e) { this.setStatus((e as Error).message, true); }
    };
    inp.click();
  }
  renderGunPanel() {
    const m = this.model, s = this.side, custom = m.guns();
    s.appendChild(el('p', { class: 'hint', text: 'Add your own gun or edit a built-in one. Stats and the gun picture travel with the map, and show on wall buys and in your hands.' }));
    s.appendChild(el('button', { class: 'go', id: 'ed-new-gun', text: 'Add a new custom gun', onclick: () => { m.push(); const id = m.addCustomGun(); (this as any)._gid = id; this.setStatus('New gun added. Name it, set its stats, and upload a picture.'); m.changed(false); } }));
    const ids = [...new Set([...Object.keys(custom), ...Object.keys(PRESET_GUNS)])];
    const sel = el('select', { id: 'ed-gun-sel', onchange: (e: Event) => { (this as any)._gid = (e.target as HTMLSelectElement).value; this.refresh(); } }) as HTMLSelectElement;
    for (const id of ids) {
      const d = custom[id] || PRESET_GUNS[id];
      const customMark = custom[id] && !PRESET_GUNS[id] ? ' (custom)' : (custom[id] ? ' (edited)' : '');
      sel.appendChild(el('option', { value: id, text: (d?.name || id) + customMark }));
    }
    const gid = (this as any)._gid && ids.includes((this as any)._gid) ? (this as any)._gid : ids[0];
    sel.value = gid; (this as any)._gid = gid;
    s.appendChild(sel);
    const d = custom[gid] || PRESET_GUNS[gid]; if (!d) return;
    const prev = document.createElement('canvas'); prev.width = 96; prev.height = 64; prev.className = 'gun-preview'; prev.id = 'ed-gun-preview';
    const px = prev.getContext('2d')!; px.fillStyle = '#1a201c'; px.fillRect(0, 0, 96, 64);
    px.fillStyle = '#667'; px.font = '11px sans-serif'; px.textAlign = 'center';
    if (d.sprite) {
      const im = new Image();
      im.onload = () => { px.imageSmoothingEnabled = false; px.clearRect(0, 0, 96, 64); px.fillStyle = '#1a201c'; px.fillRect(0, 0, 96, 64); const s = Math.min(88 / im.width, 56 / im.height); const w = im.width * s, h = im.height * s; px.drawImage(im, (96 - w) / 2, (64 - h) / 2, w, h); };
      im.src = d.sprite;
    } else { px.fillText('No picture yet', 48, 36); }
    s.appendChild(prev);
    s.appendChild(el('div', {}, [
      el('button', { id: 'ed-upload-gun', text: 'Upload gun PNG', onclick: () => this.uploadGun(gid) }),
      d.sprite ? el('button', { text: 'Remove picture', onclick: () => { m.push(); m.setGunSprite(gid, null); m.changed(false); } }) : null,
      custom[gid] && !PRESET_GUNS[gid] ? el('button', { text: 'Delete gun', onclick: () => { if (!confirm('Delete this custom gun?')) return; m.push(); m.removeGun(gid); (this as any)._gid = Object.keys(m.guns())[0] || Object.keys(PRESET_GUNS)[0]; m.changed(false); } }) : null
    ].filter(Boolean) as Node[]));
    s.appendChild(el('button', { text: 'Duplicate', onclick: () => { const src = custom[gid] || PRESET_GUNS[gid]; if (!src) return; m.push(); const id = gunIdFromName(src.name + ' copy', { ...PRESET_GUNS, ...custom }); m.setGun(id, { ...JSON.parse(JSON.stringify(src)), name: src.name + ' copy' }); (this as any)._gid = id; m.changed(false); } }));
    const num = (key: string, label: string, step = 1) => {
      const inp = el('input', { type: 'number', step, value: (d as any)[key] ?? 0, onchange: (e: Event) => { m.push(); const cur = { ...(m.guns()[gid] || PRESET_GUNS[gid]) }; (cur as any)[key] = +(e.target as HTMLInputElement).value; m.setGun(gid, cur); m.changed(false); } });
      return el('label', {}, [label, inp]);
    };
    const txt = (key: string, label: string) => {
      const inp = el('input', { type: 'text', value: String((d as any)[key] ?? ''), onchange: (e: Event) => { m.push(); const cur = { ...(m.guns()[gid] || PRESET_GUNS[gid]) }; (cur as any)[key] = (e.target as HTMLInputElement).value; m.setGun(gid, cur); m.changed(false); } });
      return el('label', {}, [label, inp]);
    };
    s.appendChild(el('div', { class: 'stat-grid' }, [
      txt('name', 'Name'), txt('up', 'Upgraded name'),
      num('dmg', 'Damage'), num('rate', 'Fire rate'),
      num('mag', 'Magazine'), num('reserve', 'Reserve'),
      num('reload', 'Reload (s)', 0.1), num('spread', 'Spread', 0.01),
      num('speed', 'Bullet speed'), num('pierce', 'Penetration'),
      num('pellets', 'Pellets'), num('move', 'Move speed', 0.05),
      num('weight', 'Box weight'), num('cost', 'Wall-buy price'),
      num('head', 'Headshot ×', 0.1)
    ]));
    const mode = el('select', { onchange: (e: Event) => { m.push(); const cur = { ...(m.guns()[gid] || PRESET_GUNS[gid]) }; cur.mode = (e.target as HTMLSelectElement).value as any; m.setGun(gid, cur); m.changed(false); } }) as HTMLSelectElement;
    for (const o of ['semi', 'auto', 'burst']) { const opt = el('option', { value: o, text: o }) as HTMLOptionElement; if (d.mode === o) opt.selected = true; mode.appendChild(opt); }
    s.appendChild(el('label', {}, ['Fire mode', mode]));
    s.appendChild(el('p', { class: 'hint', text: 'Set a wall-buy price for shop guns. Box weight 0 keeps a gun out of the Mystery Box.' }));
  }
  async uploadGun(gid: string) {
    const inp = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp' }) as HTMLInputElement;
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      try {
        const d = await fileToDataURL(f, 512);
        this.model.push();
        this.model.setGunSprite(gid, d.src);
        await putStored({ id: 'gun-' + gid, name: d.name, src: d.src, added: Date.now() });
        this.setStatus('Gun picture added. You will see it on wall buys and in your hands in TEST.');
        this.model.changed(false);
      } catch (e) { this.setStatus((e as Error).message, true); }
    };
    inp.click();
  }
  renderBoxPanel() {
    const m = this.model, s = this.side, b = m.box();
    m.ensureBoxWeights();
    s.appendChild(el('p', { class: 'hint', text: 'The Mystery Box costs points, then rolls a gun by weight. After enough uses, a teddy bear can appear, refund the roll, and fly the box to another spot you placed.' }));
    const field = (key: 'cost' | 'teddyMinUses' | 'teddyChance', label: string, step: number) => {
      const inp = el('input', { type: 'number', step, value: key === 'teddyChance' ? Math.round(b[key] * 100) : b[key], onchange: (e: Event) => { m.push(); const v = +(e.target as HTMLInputElement).value; m.setBox({ [key]: key === 'teddyChance' ? v / 100 : v }); m.changed(false); } });
      return el('label', {}, [label, inp]);
    };
    s.appendChild(field('cost', 'Cost', 50));
    s.appendChild(field('teddyMinUses', 'Teddy after this many uses', 1));
    s.appendChild(field('teddyChance', 'Teddy chance %', 1));
    s.appendChild(el('div', {}, [
      el('button', { text: 'Even weights', onclick: () => { m.push(); const w: Record<string, number> = {}; for (const id of Object.keys(b.weights)) w[id] = 8; m.setBox({ weights: w }); m.changed(false); } }),
      el('button', { text: 'Default weights', onclick: () => { m.push(); m.setBox({ weights: defaultBox().weights }); m.changed(false); } }),
      el('button', { text: 'No wonder weapons', onclick: () => { m.push(); const w = { ...m.box().weights }; for (const id of ['raygum', 'thundergunk', 'wunderwaffle', 'winters_growl']) w[id] = 0; m.setBox({ weights: w }); m.changed(false); } })
    ]));
    const box = el('div', { class: 'box-weights' });
    const all = { ...WEAPONS, ...m.guns() };
    for (const id of Object.keys(b.weights).sort()) {
      const d = all[id]; if (!d) continue;
      const lab = el('label', { text: d.name });
      const range = el('input', { type: 'range', min: '0', max: '20', value: String(b.weights[id]) }) as HTMLInputElement;
      const out = document.createTextNode(' ' + b.weights[id]);
      range.oninput = () => { const v = +range.value; m.setBox({ weights: { ...m.box().weights, [id]: v } }); out.textContent = ' ' + v; };
      lab.appendChild(range); lab.appendChild(out); box.appendChild(lab);
    }
    s.appendChild(box);
  }

  renderPropsPanel() {
    const m = this.model, s = this.side;
    s.appendChild(el('p', { class: 'hint', text: 'Tap the map to place a prop. Drag to move. Snap to the 1/8 grid, or turn snap off for free placement. Collision follows the preset (solid, low cover, or none); you can turn it off per item.' }));
    s.appendChild(el('label', { class: 'fld' }, ['Snap to sub-grid', el('input', { type: 'checkbox', checked: this.propSnap ? 'checked' : false, onchange: (e: Event) => { this.propSnap = (e.target as HTMLInputElement).checked; } })]));
    for (const g of PROP_GROUPS) {
      s.appendChild(el('h4', { text: g.title }));
      const grid = el('div', { class: 'tex-grid' });
      for (const id of PROP_IDS) {
        const d = PROP_DEFS[id]; if (d.group !== g.group) continue;
        const cv = this.propThumb(id);
        const b = el('button', { class: this.propKind === id ? 'on' : '', onclick: () => { this.propKind = id; this.active = 'props'; this.tool = 'place'; this.refresh(); } }, [cv, d.name]);
        grid.appendChild(b);
      }
      s.appendChild(grid);
    }
    const sel = m.sel && m.sel.kind === 'prop' ? m.props()[m.sel.i] : null;
    if (sel) {
      const i = m.sel!.i, d = PROP_DEFS[sel.kind];
      s.appendChild(el('h4', { text: 'Selected: ' + (d?.name || sel.kind) }));
      s.appendChild(this.shapeToggles(sel));
      s.appendChild(el('p', { class: 'hint', text: 'Cover preset: ' + propCoverOf(sel) + (sel.block === false ? ' (turned off)' : '') }));
      s.appendChild(el('div', {}, [
        el('button', { text: 'Rotate', onclick: () => { m.push(); m.rotateProp(i, Math.PI / 4); m.changed(false); } }),
        el('button', { text: 'Bigger', onclick: () => { m.push(); m.scaleProp(i, 1.15); m.changed(false); } }),
        el('button', { text: 'Smaller', onclick: () => { m.push(); m.scaleProp(i, 1/1.15); m.changed(false); } }),
        el('button', { text: propCoverOf(sel) === 'none' ? 'Turn collision on' : 'Turn collision off', onclick: () => { m.push(); m.togglePropBlock(i); m.changed(false); } }),
        el('button', { text: 'Delete', onclick: () => { m.push(); m.removeProp(i); m.changed(false); } })
      ]));
    }
  }
  async uploadEggSong() {
    const inp = el('input', { type: 'file', accept: 'audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.ogg,.wav,.m4a' }) as HTMLInputElement;
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      if (f.size > 12_000_000) return this.setStatus('That song is too big (max about 12 MB).', true);
      const reader = new FileReader();
      reader.onerror = () => this.setStatus('Could not read that audio file.', true);
      reader.onload = async () => {
        const src = String(reader.result || '');
        if (!src.startsWith('data:audio/') && !src.startsWith('data:application/octet-stream')) return this.setStatus('That does not look like an audio file.', true);
        this.model.push();
        this.model.setEgg({ song: src, songName: f.name.replace(/\.[^.]+$/, '').slice(0, 40) });
        try { await putStored({ id: 'egg-song', name: f.name, src, added: Date.now() }); } catch { /* optional cache */ }
        this.setStatus('Easter-egg song saved with the map.');
        this.model.changed(false);
      };
      reader.readAsDataURL(f);
    };
    inp.click();
  }

}
