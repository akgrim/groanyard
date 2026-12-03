/* The HUD is plain HTML on top of the canvas: crisp text at any size, cheap to update. */
import { Sim, Prompt, POWERS, PERKS, WEAPONS, upgradedDef } from '../sim';
import { Input } from './input';
import { isTalking, talkVersion } from './voiceUI';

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
    const key = room + talkVersion + ps.map(p => `${p.name}${p.points}${p.downed ? 1 : 0}${p.out ? 1 : 0}`).join();
    if (key === this.teamKey) return;
    this.teamKey = key; el.classList.remove('hidden');
    const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
    el.innerHTML = `<div class="tm-room">ROOM ${esc(room)}</div>` + ps.map((p, i) => `<div class="tm-p${i === me ? ' me' : ''}${p.downed ? ' down' : ''}${p.out ? ' out' : ''}"><span>${isTalking(p.name || '') ? '<i class="talk">🔊</i>' : ''}${esc(p.name || 'P' + (i + 1))}</span><b>${p.out ? 'OUT' : p.downed ? 'DOWN' : p.points}</b></div>`).join('');
  }
  update(sim: Sim, pr: Prompt | null, input: Input, me = 0, room = '') {
    this.tickPops();
    this.team(sim, me, room);
    const w = sim.world, p = w.players[me], ws = p.weapons[p.cur], base = (sim.level.guns[ws.id] || WEAPONS[ws.id]), d = ws.up ? upgradedDef(base) : base;
    if (w.round !== this.lastRound) {
      this.lastRound = w.round;
      drawChalk(Math.max(1, w.round));
      const chalk = document.getElementById('h-chalk');
      if (chalk) { chalk.classList.remove('pop'); void (chalk as HTMLElement).offsetWidth; chalk.classList.add('pop'); }
    }
    this.set('h-points', p.points.toLocaleString());
    const hpPct = Math.max(0, Math.min(100, p.hp / p.maxhp * 100)).toFixed(0);
    if (this.cache.hp !== hpPct) { this.cache.hp = hpPct; ($('h-hpfill') as HTMLElement).style.width = hpPct + '%'; }
    const vig = document.getElementById('h-vignette') as HTMLElement | null;
    if (vig) {
      const hurt = p.downed ? 0.85 : Math.max(0, 1 - p.hp / p.maxhp) * 0.7;
      vig.style.opacity = String(hurt);
    }
    this.set('h-wname', d.name + (ws.upT > 0 ? ' (overclocking...)' : p.reloadT > 0 ? ' (reloading)' : ''));
    this.set('h-ammo', ws.mag + ' / ' + ws.res);
    const nadeIcons = '●'.repeat(p.nades);
    const cling = (p.stickies > 0 || p.nadeKind === 'sticky') ? (' <span class="eq-cling">' + '◆'.repeat(Math.max(1, p.stickies)) + '</span>') : '';
    const clay = (p.clayOwned || p.claymores > 0) ? (' <span class="eq-clay">' + '▲'.repeat(Math.max(0, p.claymores)) + '</span>') : '';
    const cook = p.nadeArmed ? (p.cookT > 0 ? ' <span class="eq-cook">COOKING</span>' : ' <span class="eq-cook">PIN</span>') : '';
    const found = w.feels.filter(f => f.on).length;
    const feels = w.feels && w.feels.length ? `<span class="eq-feels">${w.feelDone ? 'Film Feels done' : 'Film Feels ' + found + '/' + w.feels.length}</span>` : '';
    this.set('h-eq', `<span class="eq-nade">${nadeIcons}</span>${cling}${clay}${cook}${feels}`, true);
    const fx: string[] = [];
    if (w.fx.twice > 0) fx.push(`<span class="pwr p-twice">2X <small>${Math.ceil(w.fx.twice)}</small></span>`);
    if (w.fx.onetap > 0) fx.push(`<span class="pwr p-ik">IK <small>${Math.ceil(w.fx.onetap)}</small></span>`);
    if (w.fx.firesale > 0) fx.push(`<span class="pwr p-sale">$ <small>${Math.ceil(w.fx.firesale)}</small></span>`);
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
  debug(s: string) { $('h-debug').classList.remove('hidden'); this.set('h-debug', s); }
}
function esc(s: string) { return s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!)); }
