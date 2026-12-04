/* The HUD is plain HTML on top of the canvas: crisp text at any size, cheap to update. */
import { Sim, Prompt, POWERS, PERKS, WEAPONS, upgradedDef } from '../sim';
import { Input } from './input';
import { isTalking, talkVersion } from './voiceUI';
import { drawPortrait, crewFor, CREW_CSS } from './portrait';
import { goalText } from './goal';
import { drawPowerIcon } from './powerIcons';
const iconUrls: Record<string, string> = {};
const puIcon = (id: string) => { if (!iconUrls[id]) { const c = document.createElement('canvas'); c.width = c.height = 48; drawPowerIcon(c.getContext('2d')!, id, 48, false); iconUrls[id] = c.toDataURL(); } return `<img class="pu-ic" src="${iconUrls[id]}" alt="">`; };
import { gunClass } from './gunArt';
import { gunCanvas, gunGeom, specFor, SHEET_W, SHEET_H } from './gunSheet';

const gunImgs: Record<string, HTMLImageElement> = {};
/** Draws the equipped gun into the HUD weapon slot: its sprite when it has one, otherwise a class silhouette. */
export function drawWeaponSlot(c: HTMLCanvasElement, id: string, def: any, up: boolean, redraw: () => void) {
  const x = c.getContext('2d'); if (!x) return;
  x.clearRect(0, 0, c.width, c.height);
  const src = def && typeof def.sprite === 'string' ? def.sprite : '';
  if (src) {
    let im = gunImgs[src];
    if (!im) { im = gunImgs[src] = new Image(); im.onload = redraw; im.src = src; }
    if (im.complete && im.naturalWidth) { const s = Math.min(c.width / im.naturalWidth, c.height / im.naturalHeight) * 0.95, w = im.naturalWidth * s, h = im.naturalHeight * s; x.drawImage(im, (c.width - w) / 2, (c.height - h) / 2, w, h); }
  } else {
    // our own side-profile picture of this gun (Pack-a-Punch variant when upgraded), cropped to the gun and centred
    const cls = gunClass(id, def), spec = specFor(id, cls), g = gunGeom(spec);
    const gx0 = 2, gw = Math.min(SHEET_W - gx0, spec.len + 8), top = 2, gh = SHEET_H - 6;
    const s = Math.min(c.width * 0.94 / gw, c.height * 0.92 / gh), dw = gw * s, dh = gh * s;
    void g; x.imageSmoothingEnabled = true;
    x.drawImage(gunCanvas(id, cls, up), gx0, top, gw, gh, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
  }
  if (up) { x.strokeStyle = '#c58bff'; x.lineWidth = 2; x.strokeRect(1, 1, c.width - 2, c.height - 2); }
}

const $ = (id: string) => document.getElementById(id)!;

const PERK_LETTER: Record<string, string> = {
  ironhide: 'J', quickhands: 'S', doubletap: 'D', staminup: 'U',
  phdflopper: 'P', mulekick: 'M', deadshot: 'Y', secondwind: 'Q',
};

function chalkTallies(ctx: CanvasRenderingContext2D, n: number, x: number, y: number) {
  ctx.strokeStyle = '#c23a2e';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(80,0,0,0.55)';
  ctx.shadowBlur = 1;
  const groups = Math.floor(n / 5);
  const rem = n % 5;
  let cx = x;
  for (let g = 0; g < groups; g++) {
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 9, y);
      ctx.lineTo(cx + i * 9 + 2, y + 34);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - 3, y + 30);
    ctx.lineTo(cx + 34, y + 4);
    ctx.stroke();
    cx += 46;
  }
  for (let i = 0; i < rem; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 9, y);
    ctx.lineTo(cx + i * 9 + 2, y + 34);
    ctx.stroke();
  }
}

function drawChalk(n: number) {
  const c = document.getElementById('h-chalk') as HTMLCanvasElement | null;
  if (!c) return;
  const ctx = c.getContext('2d'); if (!ctx) return;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.save();
  ctx.translate(2, 2);
  if (n <= 0) { ctx.restore(); return; }
  if (n <= 10) chalkTallies(ctx, n, 8, 18);
  else {
    ctx.fillStyle = '#c23a2e';
    ctx.font = 'bold 58px "Palatino Linotype", Palatino, "Times New Roman", serif';
    ctx.shadowColor = 'rgba(40,0,0,0.55)';
    ctx.shadowBlur = 2;
    ctx.fillText(String(n), 6, 64);
  }
  ctx.restore();
}

export class Hud {
  imgTick = 0;
  cache: Record<string, string> = {}; bannerT: any = null; lastRound = -1;
  pops: { el: HTMLDivElement; t: number }[] = [];
  show(touch: boolean) { $('hud').classList.remove('hidden'); $('touch').classList.toggle('hidden', !touch); }
  hide() { $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('h-banner').classList.add('hidden'); }
  set(id: string, v: string, html = false) {
    if (!$(id)) return;
    if (this.cache[id] === v) return;
    this.cache[id] = v;
    if (html) $(id).innerHTML = v; else $(id).textContent = v;
  }
  popup(n: number) {
    const wrap = document.getElementById('h-pops'); if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'h-pop';
    el.textContent = (n >= 0 ? '+' : '') + n;
    wrap.appendChild(el);
    this.pops.push({ el, t: performance.now() });
  }
  tickPops() {
    const now = performance.now();
    this.pops = this.pops.filter(({ el, t }) => {
      if (now - t > 900) { el.remove(); return false; }
      return true;
    });
  }
  /** Online: room code chip and teammates' names, points and state. */
  private teamKey = '';
  team(sim: Sim, me: number, room: string) {
    const el = document.getElementById('h-team'); if (!el) return;
    const ps = sim.world.players;
    if (!room) { if (this.teamKey) { el.innerHTML = ''; this.teamKey = ''; } el.classList.add('hidden'); return; }
    const key = room + talkVersion + ps.map(p => `${p.name}${p.points}${p.downed ? 1 : 0}${p.out ? 1 : 0}${p.crew}`).join();
    if (key === this.teamKey) return;
    this.teamKey = key; el.classList.remove('hidden');
    const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    el.innerHTML = `<div class="tm-room">ROOM ${esc(room)}</div>` + ps.map((p, i) => `<div class="tm-p${i === me ? ' me' : ''}${p.downed ? ' down' : ''}${p.out ? ' out' : ''}" style="border-left-color:${CREW_CSS[(p.crew ?? i) % 4]}"><span>${isTalking(p.name || '') ? '<i class="talk">🔊</i>' : ''}${esc(p.name || 'P' + (i + 1))}</span><b>${p.out ? 'OUT' : p.downed ? 'DOWN' : p.points}</b></div>`).join('');
  }
  private goalTop = -1; private goalTick = 0;
  /** Round goal / next objective under the top bar, always visible during a game. */
  goal(sim: Sim, me: number) {
    const g = goalText(sim.world, me, sim.level);
    this.set('h-goal-main', g.main); this.set('h-goal-next', g.next);
    const el = document.getElementById('h-goal');
    if (!el) return;
    if (this.cache.goalTone !== g.tone) { this.cache.goalTone = g.tone; el.className = 'tone-' + g.tone; }
    if (this.goalTick++ % 10 === 0) this.layoutUnderBar();
  }
  /** Everything that sits under the top bar (goal line, power/perk chips, room + team list, editor BACK) is stacked
      from the bar's real bottom edge, so nothing hides under it or overlaps on any phone size or orientation. */
  layoutUnderBar() {
    const bar = document.getElementById('h-bar'), goal = document.getElementById('h-goal');
    const fx = document.getElementById('h-fx'), team = document.getElementById('h-team'), edit = document.getElementById('h-edit');
    if (!bar || !goal) return;
    const css = getComputedStyle(document.documentElement);
    const safeL = parseFloat(css.getPropertyValue('--sal')) || 0;
    const left = Math.max(8, safeL + 6), gap = 4;
    const top0 = bar.getBoundingClientRect().bottom + gap;
    const set = (e: HTMLElement, prop: string, v: string) => { if (e.style.getPropertyValue(prop) !== v) e.style.setProperty(prop, v, 'important'); };
    set(goal, 'top', top0 + 'px');
    const g = goal.getBoundingClientRect();
    // left column: chips, then the team list; beside the goal line when there is room, else under it
    let y = top0;
    const colW = Math.max(fx && fx.childElementCount ? fx.getBoundingClientRect().width : 0, team && !team.classList.contains('hidden') ? team.getBoundingClientRect().width : 0);
    if (left + colW + 8 > g.left) y = g.bottom + gap;
    if (fx) {
      set(fx, 'top', y + 'px'); set(fx, 'left', left + 'px'); set(fx, 'transform', 'none');
      if (fx.childElementCount) y = fx.getBoundingClientRect().bottom + gap;
    }
    if (team) { set(team, 'top', y + 'px'); set(team, 'left', left + 'px'); }
    if (edit) set(edit, 'top', Math.max(top0, g.bottom + gap) + 'px');
    const ban = document.getElementById('h-banner'); if (ban) set(ban, 'top', Math.max(g.bottom + 10, innerHeight * 0.16) + 'px'); // round banner never covers the goal line
  }
  update(sim: Sim, pr: Prompt | null, input: Input, me = 0, room = '') {
    this.tickPops();
    this.team(sim, me, room);
    this.goal(sim, me);
    const w = sim.world, p = w.players[me], ws = p.weapons[p.cur], base = (sim.level.guns[ws.id] || WEAPONS[ws.id]), d = ws.up ? upgradedDef(base) : base;
    if (w.round !== this.lastRound) {
      this.lastRound = w.round;
      drawChalk(Math.max(1, w.round));
      const chalk = document.getElementById('h-chalk');
      if (chalk) { chalk.classList.remove('pop'); void (chalk as HTMLElement).offsetWidth; chalk.classList.add('pop'); }
    }
    this.set('h-points', p.points.toLocaleString());
    // top bar: portrait (re-drawn when hurt changes in steps), name, weapon image + slot
    const hurtStep = p.downed ? 1 : Math.round(Math.max(0, 1 - p.hp / p.maxhp) * 4) / 4;
    const crew = p.crew ?? me, pk = crew + ':' + hurtStep;
    if (this.cache.portrait !== pk) { this.cache.portrait = pk; const pc = document.getElementById('h-portrait') as HTMLCanvasElement | null; if (pc) drawPortrait(pc, crew, hurtStep * 0.5); const ring = pc?.parentElement; if (ring) (ring as HTMLElement).style.setProperty('--crew', CREW_CSS[crew % 4]); }
    this.set('h-cname', p.name && room ? p.name : crewFor(crew).name);
    const wk = ws.id + (ws.up ? '+' : '') + ':' + this.imgTick;
    if (this.cache.wimg !== wk) { this.cache.wimg = wk; const wc = document.getElementById('h-wcanvas') as HTMLCanvasElement | null; if (wc) drawWeaponSlot(wc, ws.id, base, !!ws.up, () => { this.imgTick++; }); }
    this.set('h-wslot', p.weapons.length > 1 ? (p.cur + 1) + '/' + p.weapons.length : '');
    const wb = document.getElementById('h-wimg'); if (wb) wb.classList.toggle('one', p.weapons.length < 2);
    const hpPct = Math.max(0, Math.min(100, p.hp / p.maxhp * 100)).toFixed(0);
    if (this.cache.hp !== hpPct) { this.cache.hp = hpPct; ($('h-hpfill') as HTMLElement).style.width = hpPct + '%'; }
    const vig = document.getElementById('h-vignette') as HTMLElement | null;
    if (vig) {
      const hurt = p.downed ? 0.85 : Math.max(0, 1 - p.hp / p.maxhp) * 0.7;
      vig.style.opacity = String(hurt);
    }
    this.set('h-wname', d.name + (ws.upT > 0 ? ' (overclocking...)' : p.reloadT > 0 ? ' (reloading)' : ''));
    this.set('h-ammo', ws.mag + ' / ' + ws.res);
    const nadeIcons = '◆'.repeat(p.nades);
    const clay = (p.clayOwned || p.claymores > 0) ? (' <span class="eq-clay">' + '▲'.repeat(Math.max(0, p.claymores)) + '</span>') : '';
    const cook = p.nadeArmed ? (p.cookT > 0 ? ' <span class="eq-cook">AIM</span>' : ' <span class="eq-cook">READY</span>') : '';
    const found = w.feels.filter(f => f.on).length;
    const feels = w.feels && w.feels.length ? `<span class="eq-feels">${w.feelDone ? 'Film Feels done' : 'Film Feels ' + found + '/' + w.feels.length}</span>` : '';
    this.set('h-eq', `<span class="eq-nade">${nadeIcons}</span>${clay}${cook}${feels}`, true);
    const fx: string[] = [];
    if (w.fx.twice > 0) fx.push(`<span class="pwr p-twice">${puIcon('twicenice')}2X <small>${Math.ceil(w.fx.twice)}</small></span>`);
    if (w.fx.onetap > 0) fx.push(`<span class="pwr p-ik">${puIcon('onetap')}IK <small>${Math.ceil(w.fx.onetap)}</small></span>`);
    if (w.fx.firesale > 0) fx.push(`<span class="pwr p-sale">${puIcon('firesale')}$ <small>${Math.ceil(w.fx.firesale)}</small></span>`);
    if (!w.power && sim.level.hasPower) fx.push('<span class="pwr p-off">POWER OFF</span>');
    this.set('h-fx', fx.join(''), true);
    this.set('h-perks', Object.keys(p.perks).map(k => {
      const l = PERK_LETTER[k] || (PERKS[k] ? PERKS[k].name[0] : k[0].toUpperCase());
      const name = PERKS[k] ? PERKS[k].name : k;
      return `<span class="perk perk-${k}" title="${name}">${l}</span>`;
    }).join(''), true);
    const el = $('h-prompt');
    if (pr && !p.downed) {
      const key = input.usingTouch ? 'USE' : input.usingPad ? 'A' : 'E';
      const verb = pr.hold ? 'Hold ' + key : key;
      const txt = pr.can ? `${verb}: ${esc(pr.text)}${pr.cost ? `<span class="cost">${pr.cost.toLocaleString()}</span>` : ''}` : esc(pr.text);
      this.set('h-prompt', txt, true);
      el.classList.remove('hidden'); el.classList.toggle('no', pr.can && pr.cost > p.points);
    } else el.classList.add('hidden');
  }
  banner(text: string, sub: string, color: string) {
    $('h-btext').textContent = text; $('h-bsub').textContent = sub || ''; ($('h-btext') as HTMLElement).style.color = color || '#ffe9c7';
    $('h-banner').classList.remove('hidden');
    clearTimeout(this.bannerT); this.bannerT = setTimeout(() => $('h-banner').classList.add('hidden'), 2600);
  }
  /** Small, quick message that doesn't cover the fight (e.g. "AUTO on"). */
  toast(text: string) {
    let el = document.getElementById('h-toast');
    if (!el) { el = document.createElement('div'); el.id = 'h-toast'; document.body.appendChild(el); }
    el.textContent = text; el.classList.remove('hidden'); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this.toastT); this.toastT = setTimeout(() => el!.classList.add('hidden'), 1300);
  }
  toastT: any = 0;
  debug(s: string) { $('h-debug').classList.remove('hidden'); this.set('h-debug', s); }
}
function esc(s: string) { return s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!)); }
