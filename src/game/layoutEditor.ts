/* Touch controls editor (Dec 3, Artur): drag buttons, resize them, and drag/resize the two joystick zones.
   Saved per device and per orientation; Reset goes back to the stock layout. */
import { BUTTON_IDS, DEFAULT_ZONES, MIN_SCALE, MAX_SCALE, TouchLayout, Rect, orientNow, loadLayout, saveLayout, resetLayout, applyLayout, cleanRect } from './touchLayout';

const LABEL: Record<string, string> = { 't-use': 'USE', 't-reload': 'R', 't-nade': 'NADE', 't-swap': 'SWAP', 't-sprint': 'RUN', 't-auto': 'AUTO', 't-clay': 'EXP', 't-walkie': 'TALK' };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Where the stock CSS puts each button right now (measured off-screen), as viewport fractions + pixel size. */
function measureStock(): Record<string, { x: number; y: number; w: number; h: number }> {
  const touch = document.getElementById('touch')!, box = document.getElementById('touch-actions')!;
  const had = { hidden: touch.classList.contains('hidden'), menu: touch.classList.contains('menu-mode'), custom: box.classList.contains('custom'), vis: touch.style.visibility };
  touch.classList.remove('hidden', 'menu-mode'); box.classList.remove('custom'); touch.style.visibility = 'hidden';
  const saved: Record<string, string> = {};
  for (const id of BUTTON_IDS) { const b = document.getElementById(id) as HTMLElement | null; if (b) { saved[id] = b.style.cssText; b.style.removeProperty('left'); b.style.removeProperty('top'); b.style.removeProperty('transform'); } }
  const walkie = document.getElementById('t-walkie'), wh = walkie?.classList.contains('hidden'); walkie?.classList.remove('hidden');
  const out: Record<string, { x: number; y: number; w: number; h: number }> = {};
  for (const id of BUTTON_IDS) {
    const b = document.getElementById(id); if (!b) continue;
    const r = b.getBoundingClientRect();
    if (r.width > 0) out[id] = { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight, w: r.width, h: r.height };
  }
  if (wh) walkie?.classList.add('hidden');
  for (const id of BUTTON_IDS) { const b = document.getElementById(id) as HTMLElement | null; if (b) b.style.cssText = saved[id]; }
  touch.classList.toggle('hidden', had.hidden); touch.classList.toggle('menu-mode', had.menu); box.classList.toggle('custom', had.custom); touch.style.visibility = had.vis;
  // walkie is only shown online: park it next to the use button if the stock layout gave it no place
  if (!out['t-walkie'] && out['t-use']) out['t-walkie'] = { ...out['t-use'], x: clamp(out['t-use'].x - 0.25, 0.05, 0.95), w: 50, h: 34 };
  return out;
}

let open = false;
export function openLayoutEditor(onClose?: () => void) {
  if (open) return; open = true;
  const orient = orientNow();
  const stock = measureStock();
  const saved = loadLayout(orient);
  const lay: TouchLayout = {
    buttons: Object.fromEntries(BUTTON_IDS.filter(id => stock[id]).map(id => [id, saved?.buttons[id] ? { ...saved.buttons[id] } : { x: stock[id].x, y: stock[id].y, s: 1 }])),
    move: { ...(saved?.move || DEFAULT_ZONES.move) }, aim: { ...(saved?.aim || DEFAULT_ZONES.aim) }
  };
  const root = document.createElement('div'); root.id = 'layout-editor';
  root.innerHTML = `<div class="le-zone le-move"><span>MOVE STICK ZONE</span><i class="le-h tl"></i><i class="le-h br"></i></div>
    <div class="le-zone le-aim"><span>AIM STICK ZONE</span><i class="le-h tl"></i><i class="le-h br"></i></div>
    <div class="le-bar">
      <div class="le-title">Edit touch controls <small>(${orient}: rotate the phone to edit the other layout)</small></div>
      <div class="le-hint">Drag buttons to move them. Tap one, then use the size slider. Drag a zone or its corner dots to change where each stick starts.</div>
      <label class="le-size">Size <input id="le-size" type="range" min="${MIN_SCALE * 100}" max="${MAX_SCALE * 100}" step="5" value="100" disabled /> <b id="le-sel">tap a button</b></label>
      <div class="le-btns"><button id="le-save" class="tvbtn">Save</button><button id="le-reset">Reset to default</button><button id="le-cancel">Cancel</button></div>
    </div>`;
  document.body.appendChild(root);
  const zoneEl = { move: root.querySelector('.le-move') as HTMLElement, aim: root.querySelector('.le-aim') as HTMLElement };
  const drawZone = (k: 'move' | 'aim') => { const r = lay[k], e = zoneEl[k]; e.style.left = r.x * 100 + 'vw'; e.style.top = r.y * 100 + 'vh'; e.style.width = r.w * 100 + 'vw'; e.style.height = r.h * 100 + 'vh'; };
  const btnEls: Record<string, HTMLElement> = {};
  let sel: string | null = null;
  const size = root.querySelector('#le-size') as HTMLInputElement, selName = root.querySelector('#le-sel') as HTMLElement;
  const drawBtn = (id: string) => {
    const p = lay.buttons[id], e = btnEls[id], st = stock[id];
    e.style.left = p.x * 100 + 'vw'; e.style.top = p.y * 100 + 'vh';
    e.style.width = st.w * p.s + 'px'; e.style.height = st.h * p.s + 'px';
    e.style.fontSize = Math.round(11 * Math.min(1.4, p.s)) + 'px';
  };
  const select = (id: string | null) => {
    sel = id; for (const [k, e] of Object.entries(btnEls)) e.classList.toggle('sel', k === id);
    size.disabled = !id; selName.textContent = id ? LABEL[id] + ' ' + Math.round(lay.buttons[id].s * 100) + '%' : 'tap a button';
    if (id) size.value = String(Math.round(lay.buttons[id].s * 100));
  };
  for (const id of Object.keys(lay.buttons)) {
    const e = document.createElement('div'); e.className = 'le-btn' + (Math.abs(stock[id].w - stock[id].h) < 3 ? ' round' : ''); e.textContent = LABEL[id]; e.dataset.id = id;
    root.insertBefore(e, root.querySelector('.le-bar')); btnEls[id] = e; drawBtn(id);
    drag(e, (dx, dy) => { const p = lay.buttons[id]; p.x = clamp(p.x + dx / innerWidth, 0.02, 0.98); p.y = clamp(p.y + dy / innerHeight, 0.02, 0.98); drawBtn(id); }, () => select(id));
  }
  size.oninput = () => { if (!sel) return; lay.buttons[sel].s = Number(size.value) / 100; drawBtn(sel); selName.textContent = LABEL[sel] + ' ' + size.value + '%'; };
  for (const k of ['move', 'aim'] as const) {
    drawZone(k);
    const e = zoneEl[k];
    drag(e, (dx, dy) => { const r = lay[k]; lay[k] = cleanRect({ ...r, x: r.x + dx / innerWidth, y: r.y + dy / innerHeight }); drawZone(k); });
    drag(e.querySelector('.tl') as HTMLElement, (dx, dy) => { const r = lay[k], nx = clamp(r.x + dx / innerWidth, 0, r.x + r.w - 0.1), ny = clamp(r.y + dy / innerHeight, 0, r.y + r.h - 0.1); lay[k] = cleanRect({ x: nx, y: ny, w: r.w + (r.x - nx), h: r.h + (r.y - ny) }); drawZone(k); });
    drag(e.querySelector('.br') as HTMLElement, (dx, dy) => { const r = lay[k]; lay[k] = cleanRect({ ...r, w: clamp(r.w + dx / innerWidth, 0.1, 1 - r.x), h: clamp(r.h + dy / innerHeight, 0.1, 1 - r.y) }); drawZone(k); });
  }
  const close = () => { open = false; root.remove(); removeEventListener('resize', onRot); applyLayout(); onClose?.(); };
  const onRot = () => { if (orientNow() !== orient) { close(); openLayoutEditor(onClose); } };
  addEventListener('resize', onRot);
  (root.querySelector('#le-save') as HTMLElement).onclick = () => { saveLayout(orient, lay); close(); };
  (root.querySelector('#le-cancel') as HTMLElement).onclick = close;
  (root.querySelector('#le-reset') as HTMLElement).onclick = () => { resetLayout(orient); close(); openLayoutEditor(onClose); };
  (window as any).__gyLayout = { lay, select, close, root };
}

/** Pointer drag helper: calls move(dx, dy) in pixels; a press without movement counts as a tap. */
function drag(el: HTMLElement, move: (dx: number, dy: number) => void, tap?: () => void) {
  el.addEventListener('pointerdown', e => {
    e.stopPropagation(); e.preventDefault();
    let lx = e.clientX, ly = e.clientY, moved = 0;
    try { el.setPointerCapture(e.pointerId); } catch { /* */ }
    tap?.();
    const mv = (ev: PointerEvent) => { if (ev.pointerId !== e.pointerId) return; const dx = ev.clientX - lx, dy = ev.clientY - ly; lx = ev.clientX; ly = ev.clientY; moved += Math.abs(dx) + Math.abs(dy); move(dx, dy); };
    const up = (ev: PointerEvent) => { if (ev.pointerId !== e.pointerId) return; el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
}
