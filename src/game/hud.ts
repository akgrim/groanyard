/* The HUD is plain HTML on top of the canvas: crisp text at any size, cheap to update. */
import { Sim, Prompt, POWERS, PERKS, WEAPONS, upgradedDef } from '../sim';
import { Input } from './input';

const $ = (id: string) => document.getElementById(id)!;
export class Hud {
  cache: Record<string, string> = {}; bannerT: any = null;
  show(touch: boolean) { $('hud').classList.remove('hidden'); $('touch').classList.toggle('hidden', !touch); }
  hide() { $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('h-banner').classList.add('hidden'); }
  set(id: string, v: string, html = false) { if (this.cache[id] === v) return; this.cache[id] = v; if (html) $(id).innerHTML = v; else $(id).textContent = v; }
  update(sim: Sim, pr: Prompt | null, input: Input) {
    const w = sim.world, p = w.players[0], ws = p.weapons[p.cur], base = (sim.level.guns[ws.id] || WEAPONS[ws.id]), d = ws.up ? upgradedDef(base) : base;
    this.set('h-round', 'Round ' + Math.max(1, w.round));
    this.set('h-points', p.points.toLocaleString() + ' pts');
    const hpPct = Math.max(0, Math.min(100, p.hp / p.maxhp * 100)).toFixed(0);
    if (this.cache.hp !== hpPct) { this.cache.hp = hpPct; ($('h-hpfill') as HTMLElement).style.width = hpPct + '%'; }
    this.set('h-wname', d.name + (ws.upT > 0 ? ' (overclocking...)' : p.reloadT > 0 ? ' (reloading)' : ''));
    this.set('h-ammo', ws.mag + ' / ' + ws.res);
    const eq = ['Frags ' + p.nades];
    if (p.stickies > 0 || p.nadeKind === 'sticky') eq.push('Cling-tex ' + p.stickies);
    if (p.clayOwned || p.claymores > 0) eq.push('Clay ' + p.claymores);
    if (p.nadeArmed) eq.push(p.cookT > 0 ? 'COOKING' : 'PIN PULLED');
    const found = w.feels.filter(f => f.on).length;
    if (w.feels && w.feels.length) eq.push(w.feelDone ? 'Film Feels done' : 'Film Feels ' + found + '/' + w.feels.length);
    this.set('h-eq', eq.join('  ·  '));
    const fx: string[] = [];
    if (w.fx.twice > 0) fx.push(POWERS.twicenice.name + ' ' + Math.ceil(w.fx.twice) + 's');
    if (w.fx.onetap > 0) fx.push(POWERS.onetap.name + ' ' + Math.ceil(w.fx.onetap) + 's');
    if (!w.power && sim.level.hasPower) fx.push('Power is off');
    this.set('h-fx', fx.join('  ·  '));
    this.set('h-perks', Object.keys(p.perks).map(k => PERKS[k].name).join('  ·  '));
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
