/* The always-on round goal / next objective line under the top bar (Dec 3, Artur). Pure: tests call it directly. */
import type { World } from '../sim/types';

export interface GoalLevel { hasPower: boolean; stations: { kind: string }[] }

export function goalText(w: World, me: number, lv: GoalLevel): { main: string; next: string; tone: 'ok' | 'warn' | 'bad' } {
  const p = w.players[me];
  const left = Math.max(0, w.toSpawn - w.spawned) + w.zombies.filter(z => z.hp > 0 && z.dieT <= 0).length;
  const zword = (n: number) => (w.special ? (n === 1 ? 'hellhound' : 'hellhounds') : (n === 1 ? 'zombie' : 'zombies'));
  let next = '';
  const pap = lv.stations.some(s => s.kind === 'bench');
  if (lv.hasPower && !w.power) next = 'Next: find the power switch';
  else if (pap && p && !p.weapons.some(x => x.up)) next = 'Next: Pack-a-Lunch your gun (5000)';
  else if (p && !p.perks.ironhide && lv.stations.some(s => s.kind === 'perk')) next = 'Next: buy Jugger-Nog (2500)';
  else next = `Next: survive round ${w.round + 1}`;
  if (!p) return { main: `Round ${w.round}`, next, tone: 'ok' };
  if (p.out) return { main: 'You are out: you come back at the start of the next round', next, tone: 'bad' };
  if (p.downed) return { main: `You are down! Hold on for a revive (${Math.max(0, Math.ceil(p.bleedT))} s)`, next: '', tone: 'bad' };
  const downMate = w.players.find((q, i) => i !== me && q.downed && !q.out);
  if (downMate) return { main: `Revive ${downMate.name || 'your teammate'}! Hold Use next to them`, next, tone: 'bad' };
  if (w.roundState === 'break') return { main: `Round ${w.round + 1} starts in ${Math.max(0, Math.ceil(w.breakT))} s: rebuild boards and spend points`, next, tone: 'warn' };
  return { main: `Round ${w.round}: ${left} ${zword(left)} left`, next, tone: 'ok' };
}
