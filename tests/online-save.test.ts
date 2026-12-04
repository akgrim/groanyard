import { it, expect } from 'vitest';
import { NetHost, NetClient, Link } from '../src/net/session';
import { takeSlot } from '../src/game/suspend';
/* AR (Dec 4, Artur): online Save and Quit saves the game for every player; any of them can host it again. */
function join(host: NetHost, name: string) {
  let client!: NetClient;
  const toClient: Link = { id: 'h', sendRel: m => client.handle(JSON.parse(JSON.stringify(m))), sendFast: m => client.handle(JSON.parse(JSON.stringify(m))), close: () => {} };
  const toHost: Link = { id: name, sendRel: m => host.handle(toClient, JSON.parse(JSON.stringify(m))), sendFast: m => host.handle(toClient, JSON.parse(JSON.stringify(m))), close: () => host.drop(toClient) };
  client = new NetClient(toHost, name); client.hello();
  return client;
}
it('AR: each client gets its own copy (chunked), and a client can ask for the save', () => {
  const host = new NetHost('ABCDE', 'Host'), a = join(host, 'Ann');
  host.seats[a.seat]!.pi = 1;
  let asked = 0; host.onSaveReq = () => asked++;
  a.requestSave(); expect(asked).toBe(1);
  let got: any = null, why = '';
  a.onEnd = (w, sv) => { why = w; got = sv; };
  const big = 'x'.repeat(150000);
  host.endAll('saved', s => ({ kind: 'host', mine: s.pi, big }));
  expect(why).toBe('saved'); expect(got.mine).toBe(1); expect(got.big.length).toBe(150000);
});
it('AR: resuming my copy moves my player into slot 0', () => {
  const w: any = { players: [{ id: 0, name: 'Host', points: 5 }, { id: 1, name: 'Ann', points: 900 }] };
  takeSlot(w, 1);
  expect(w.players[0]).toMatchObject({ id: 0, name: 'Ann', points: 900 });
  expect(w.players[1]).toMatchObject({ id: 1, name: 'Host' });
});
