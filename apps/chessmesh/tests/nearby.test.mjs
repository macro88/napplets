import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { Link, preferred, routes } from '../src/nearby.ts';

globalThis.window = { setTimeout, clearTimeout };
const noop = () => {};
const events = { changed: noop, joined: noop, lost: noop, receive: noop };
const user = 'a'.repeat(64);
const room = (id, name = 'Cabin') => ({ id, name, reachable: 1, address: 'neighborhood://room-' + id });
const nearby = { ...room('local', 'nearby'), autoAccept: true };
const peer = (id) => ({ id, name: 'Sam', link: 'proximity', reachable: true, address: 'neighborhood://peer-' + id });

function harness(t, previous = '') {
  const calls = { lists: 0, peers: 0, active: 0, peak: 0, subscriptions: [], sent: [] };
  let notify;
  const neighbor = {
    rooms: [],
    info: async () => ({ features: ['nearby'] }),
    async list() {
      calls.lists++;
      return this.rooms;
    },
    async peers(id) {
      calls.peers++;
      calls.peak = Math.max(calls.peak, ++calls.active);
      try {
        if (calls.active > 8) throw Error('denied');
        await Promise.resolve();
        return [peer(id)];
      } finally {
        calls.active--;
      }
    },
    onEvent(callback) {
      notify = callback;
      return { close: noop };
    },
  };
  const outbox = {
    subscribe(_, options) {
      calls.subscriptions.push(options.relays);
      return { on: noop, close: noop };
    },
    async publish(event, options) {
      calls.sent.push({ event, options });
      return { ok: true, relays: { [options.relays[0]]: true } };
    },
  };
  const host = { neighbor, outbox, identity: { getPublicKey: async () => user } };
  const link = new Link(host, user, 'Player', events, '', previous);
  t.after(() => link.close());
  return { calls, neighbor, link, notify: () => notify() };
}

for (const count of [9, 18]) {
  test(count + ' room changes produce one scan and pick the one live nearby phone', async (t) => {
    const { calls, neighbor, link, notify } = harness(t);
    await link.start();
    neighbor.rooms = [...Array.from({ length: 8 }, (_, i) => room(String(i))), nearby];
    for (let i = 0; i < count; i++) notify();
    await settle();
    assert.equal(calls.lists, 2); // Initial empty snapshot, then one burst.
    assert.equal(calls.peers, 9);
    assert.equal(calls.peak, 1);
    assert.equal(link.available.length, 9);
    assert.equal(link.available[0].automatic, true);
    assert.equal(link.available[1].roomName, 'Cabin');
    assert.deepEqual(calls.subscriptions, [[peer('local').address]]);
    assert.equal(calls.sent.length, 1);
    assert.deepEqual(calls.sent[0].options, { relays: [peer('local').address], toOutbox: false });
    assert.doesNotMatch(calls.sent[0].event.content, /neighborhood:/);
  });
}

test('an automatic route requires the feature, exact room name and unambiguous auto-accept flag', async () => {
  const n = { list: async () => [room('other'), nearby], peers: async (id) => [peer(id)] };
  assert.equal((await routes(n, false))[0].id, 'other');
  for (const extra of [
    [room('name-only', 'nearby')],
    [{ ...room('other', 'Nearby'), autoAccept: true }],
    [nearby, { ...nearby, id: 'another' }],
  ]) {
    const peers = await routes({ ...n, list: async () => extra }, true);
    assert(peers.every((p) => !p.automatic));
  }
});

test('a superseded read is discarded and one fresh scan runs after the in-flight read', async (t) => {
  const { calls, neighbor, link, notify } = harness(t);
  await link.start();
  const gate = Promise.withResolvers();
  const original = neighbor.peers;
  neighbor.rooms = [room('old')];
  neighbor.peers = async () => gate.promise;
  notify();
  await settle();
  neighbor.rooms = [nearby];
  neighbor.peers = original;
  for (let i = 0; i < 18; i++) notify();
  await settle();
  assert.equal(calls.lists, 2);
  gate.resolve([peer('old')]);
  await settle();
  assert.equal(calls.lists, 3);
  assert.deepEqual(calls.subscriptions, [[peer('local').address]]);
  assert.equal(calls.sent.length, 1);
});

test('a known route is reused by exact address and otherwise the live nearby phone is used', async (t) => {
  const address = peer('known').address;
  const { calls, neighbor, link, notify } = harness(t, address);
  neighbor.rooms = [nearby, room('known')];
  await link.start();
  assert.deepEqual(calls.subscriptions, [[address]]);
  neighbor.rooms = [nearby];
  notify();
  await settle();
  assert.equal(link.lastAddress, peer('local').address);
  assert.equal(calls.sent.length, 2);
});

test('one saved connection stays a choice until explicitly selected', async (t) => {
  const { calls, neighbor, link } = harness(t);
  neighbor.rooms = [room('club')];
  await link.start();
  assert.equal(link.status, 'Choose the phone to play');
  assert.equal(calls.sent.length, 0);
  link.choose(0);
  await settle();
  assert.deepEqual(calls.subscriptions, [[peer('club').address]]);
  assert.equal(calls.sent.length, 1);
});

test('a disappearing alternative does not make the remaining stranger the default', async (t) => {
  const { calls, neighbor, link, notify } = harness(t);
  neighbor.rooms = [room('one'), room('two')];
  await link.start();
  neighbor.rooms = [room('two')];
  notify();
  link.choose(0);
  await settle();
  assert.deepEqual(calls.sent, []);
  assert.equal(link.available.length, 1);
  assert.equal(link.status, 'Choose the phone to play');
});

test('a closed search ignores pending reads and delayed notifications', async (t) => {
  const { calls, neighbor, link, notify } = harness(t);
  await link.start();
  const gate = Promise.withResolvers();
  neighbor.rooms = [nearby];
  neighbor.peers = () => gate.promise;
  notify();
  await settle();
  link.close();
  gate.resolve([peer('local')]);
  notify();
  await settle();
  assert.equal(calls.lists, 2);
  assert.deepEqual(calls.subscriptions, []);
  assert.deepEqual(calls.sent, []);
});

test('two live nearby phones, or a stranger replacing a known phone, stay a choice', () => {
  const live = (id) => ({ ...peer(id), automatic: true });
  assert.equal(preferred([live('a'), live('b')]), -1);
  assert.equal(preferred([peer('club'), live('a')]), 1);
  assert.equal(preferred([peer('club')], peer('known').address), -1);
  assert.equal(preferred([peer('club')]), -1);
  assert.equal(preferred([{ ...live('a'), link: 'local' }, peer('b')]), -1);
});

/** Two guests on shells that ask once per link, then sign short messages on one topic. */
function pair(t, { cap = 120, lag = 0 } = {}) {
  const sides = [0, 1].map((i) => ({
    user: 'ab'[i].repeat(64), address: 'neighborhood://peer-' + i, asked: 0, signed: 0, permit: false,
    stored: [], log: [], refuse: false, clock: lag,
  }));
  let serial = 0;
  const make = (i, expected = '') => {
    const me = sides[i], you = sides[1 - i];
    me.log = [];
    const neighbor = {
      info: async () => ({ features: ['nearby'] }),
      list: async () => [{ ...nearby, reachable: 1 }],
      peers: async () => [{ id: 'p', link: 'proximity', reachable: true, address: me.address }],
      onEvent: (f) => ((me.notify = f), { close: noop }),
    };
    const outbox = {
      subscribe: (filters) => ({
        on(name, f) {
          if (name !== 'event') return;
          me.read = (event) =>
            event.tags.some(([, x]) => filters[0]['#t'].includes(x)) && f({ event });
          for (const event of [...me.stored]) queueMicrotask(() => me.read?.(event));
        },
        close: () => (me.read = undefined),
      }),
      async publish(event, { relays }) {
        const eligible = Buffer.byteLength(event.content) <= 4096 && me.permit && me.signed < cap;
        if (!eligible) {
          me.asked++;
          if (me.refuse) return { ok: false, error: 'publish denied' };
          me.permit = true;
          me.signed = 0;
        }
        me.signed++;
        const signed = { ...event, id: (++serial).toString(16).padStart(64, '0'), pubkey: me.user };
        signed.created_at += me.clock;
        you.stored.push(signed);
        you.read?.(signed);
        return { ok: true, eventId: signed.id, relays: { [relays[0]]: true } };
      },
    };
    const link = new Link({ neighbor, outbox, identity: { getPublicKey: async () => me.user } }, me.user, 'P' + i, {
      changed: noop,
      joined: () => me.log.push('joined'),
      lost: () => me.log.push('lost'),
      receive: (m) => me.log.push(m),
    }, expected);
    t.after(() => link.close());
    return link;
  };
  return { sides, make };
}
const settled = async () => { for (let i = 0; i < 12; i++) await settle(); };

test('saved game hints overtaking confirmation require both nonces and the verified sender', async (t) => {
  for (const mismatch of ['', 'sender', 'from', 'to']) {
    const { sides, make } = pair(t);
    const link = make(0);
    await link.start();
    const [us, them] = sides;
    const to = JSON.parse(them.stored[0].content).from;
    const from = 'c'.repeat(24), data = [['a'.repeat(24), 3]];
    const inject = (type, k) => {
      const bad = type === 'saved' ? mismatch : '';
      us.read({
        kind: 1, pubkey: bad === 'sender' ? 'f'.repeat(64) : them.user,
        id: k.repeat(64), tags: [['t', 'chessmesh-v2']], created_at: Math.floor(Date.now() / 1000),
        content: JSON.stringify({ type, id: k.repeat(24), resume: true,
          data: type === 'saved' ? data : 'Guest',
          from: bad === 'from' ? 'b'.repeat(24) : from, to: bad === 'to' ? 'e'.repeat(24) : to }),
      });
    };
    inject('saved', '1');
    assert.deepEqual(us.log, []);
    inject('confirm', '2');
    assert.deepEqual(us.log, mismatch ? ['joined'] : ['joined', {type: 'saved', data, sender: them.user}]);
  }
});

test('both players connect with one approval each and long content stays inside it', async (t) => {
  const { sides, make } = pair(t);
  const a = make(0), b = make(1);
  await a.start();
  await settled();
  assert.equal(a.connected, false);
  await b.start();
  await settled();
  assert(a.connected && b.connected);
  assert.deepEqual([a.name, b.name], ['P1', 'P0']);
  assert.deepEqual(sides.map((s) => s.asked), [1, 1]);
  assert(sides.every((s) => s.signed <= 3), 'the introduction stays short');
  const data = { line: 'e2e4 '.repeat(1500), note: '"👏\\é"'.repeat(200) };
  assert.equal(await a.send('series', data), 'ok');
  assert.deepEqual(sides[1].log.at(-1).data, data);
  assert.deepEqual(sides.map((s) => s.asked), [1, 1]);
});

test('a refused approval asks nothing further until the player tries again', async (t) => {
  const { sides, make } = pair(t);
  sides[0].refuse = true;
  const a = make(0), b = make(1);
  await a.start();
  await b.start();
  await settled();
  assert.equal(a.failed, true);
  assert.match(a.status, /allow signing for the session/);
  assert.equal(sides[0].asked, 1);
  assert.equal(b.connected, false);
});

test('a player who reopens the game rejoins, and a replayed greeting never disconnects one', async (t) => {
  const { sides, make } = pair(t);
  const a = make(0), first = make(1);
  await a.start();
  await first.start();
  await settled();
  const greeting = sides[0].stored.find((e) => JSON.parse(e.content).type === 'hello');
  const replayed = { ...greeting, content: greeting.content.replace(/"from":"[^"]+"/, '"from":"' + 'c'.repeat(24) + '"') };
  sides[0].read(replayed);
  await settled();
  assert.equal(a.connected, true);
  assert.deepEqual(sides[0].log, ['joined']);
  first.close();
  sides[1].clock = 5;
  const again = make(1);
  await again.start();
  await settled();
  assert(a.connected && again.connected);
  assert.deepEqual(sides[0].log, ['joined', 'lost', 'joined']);
  assert.equal(await a.send('sync', { ok: 1 }), 'ok');
  assert.deepEqual(sides[1].log.at(-1).data, { ok: 1 });
});

test('leaving tells the other player, who keeps looking for the same person', async (t) => {
  const { sides, make } = pair(t);
  const a = make(0), b = make(1);
  await a.start();
  await b.start();
  await settled();
  b.leave();
  await settled();
  assert.equal(a.connected, false);
  assert.deepEqual(sides[0].log, ['joined', 'lost']);
  a.expected = sides[1].user;
  sides[1].clock = 5;
  const again = make(1);
  await again.start();
  await settled();
  assert(a.connected && again.connected);
});

test('an older Chessmesh is named instead of leaving both players waiting', async (t) => {
  const { sides, make } = pair(t);
  const a = make(0);
  await a.start();
  sides[0].read({ kind: 1, id: 'f'.repeat(64), pubkey: 'b'.repeat(64), created_at: Math.floor(Date.now() / 1000),
    tags: [['t', 'chessmesh-v1']], content: JSON.stringify({ id: 'a'.repeat(24), from: 'b'.repeat(24), type: 'hello', data: 'P' }) });
  assert.match(a.status, /older Chessmesh/);
  assert.equal(a.connected, false);
});
