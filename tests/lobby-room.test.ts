import { describe, it, expect } from 'vitest';
import { NetHost, NetClient, Link } from '../src/net/session';
import { Sim } from '../src/sim/sim';
import { EMPTY_CMD } from '../src/sim/types';
import { buildLevel } from '../src/sim/level';
import { menuRoomMap, lobbySpot } from '../src/sim/menuRoom';

/* O (Dec 4, Artur): a hosted room puts everyone in the title room together before the game starts. */
function join(host: NetHost, name: string) {
  let client!: NetClient;
  const toClient: Link = { id: 'h', sendRel: m => client.handle(JSON.parse(JSON.stringify(m))), sendFast: m => client.handle(JSON.parse(JSON.stringify(m))), close: () => {} };
  const toHost: Link = { id: name, sendRel: m => host.handle(toClient, JSON.parse(JSON.stringify(m))), sendFast: m => host.handle(toClient, JSON.parse(JSON.stringify(m))), close: () => host.drop(toClient) };
  client = new NetClient(toHost, name); client.hello();
  return { client, link: toClient };
}

describe('title-room lobby (O)', () => {
  it('relays everyone\'s position to everyone while the room waits', () => {
    const host = new NetHost('ABCDE', 'Host');
    const a = join(host, 'Ann'), b = join(host, 'Bob');
    expect(a.client.inLobby).toBe(true);
    a.client.sendLobbyPos(100, 200, 1.5);
    b.client.sendLobbyPos(300, 220, -1);
    host.setLobbyPos(250, 150, 0);
    const seen = a.client.lobbyPeers.map(p => p[1]).sort();
    expect(seen).toEqual(['Ann', 'Bob', 'Host']);
    const bob = a.client.lobbyPeers.find(p => p[1] === 'Bob')!;
    expect([bob[2], bob[3]]).toEqual([300, 220]);
    // someone leaves: they vanish from the room
    host.drop(b.link); host.setLobbyPos(250, 150, 0);
    expect(a.client.lobbyPeers.map(p => p[1]).sort()).toEqual(['Ann', 'Host']);
    // game starts: lobby presence stops
    host.start(1);
    expect(a.client.inLobby).toBe(false);
    expect(a.client.lobbyPeers).toEqual([]);
    a.client.sendLobbyPos(1, 1, 0);
    expect(host.lobbyList().find(p => p[1] === 'Ann')![2]).toBe(100); // ignored after start
  });
  it('rejects junk positions', () => {
    const host = new NetHost('ABCDE', 'Host');
    const a = join(host, 'Ann');
    host.handle(a.link, { t: 'lp', x: 'x', y: NaN, a: 0 });
    expect(host.lobbyList().length).toBe(0);
  });
  it('stand spots by the table are open floor (nobody gets pushed)', () => {
    for (let k = 0; k < 4; k++) {
      const sim = Sim.create(buildLevel(menuRoomMap()), 1), p = sim.world.players[0], s = lobbySpot(k);
      p.x = s.x; p.y = s.y;
      for (let i = 0; i < 10; i++) sim.step([{ ...EMPTY_CMD }]);
      expect(Math.hypot(p.x - s.x, p.y - s.y)).toBeLessThan(2);
    }
  });
});
