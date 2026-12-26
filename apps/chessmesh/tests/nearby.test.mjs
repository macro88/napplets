import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { Link, routes } from '../src/nearby.ts';

globalThis.window = { setTimeout, clearTimeout };
const noop = () => {};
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
  const link = new Link(host, user, 'Player', noop, noop, noop, '', previous);
  t.after(() => link.close());
  return { calls, neighbor, link, notify: () => notify() };
}

for (const count of [9, 18]) {
  test(count + ' room changes produce one scan and no implicit choice between matching names', async (t) => {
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
    assert.equal(link.status, 'Choose your verified connection');
    assert.deepEqual(calls.subscriptions, []);
    assert.deepEqual(calls.sent, []);
    link.choose(0);
    await settle();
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

test('a previously selected route is reused by exact address and never silently replaced', async (t) => {
  const address = peer('known').address;
  const { calls, neighbor, link, notify } = harness(t, address);
  neighbor.rooms = [nearby, room('known')];
  await link.start();
  assert.deepEqual(calls.subscriptions, [[address]]);
  neighbor.rooms = [nearby];
  notify();
  await settle();
  assert.equal(link.lastAddress, address);
  assert.equal(link.peer, undefined);
  assert.equal(calls.sent.length, 1);
  link.choose(0);
  await settle();
  assert.equal(link.lastAddress, peer('local').address);
  assert.equal(calls.sent.length, 2);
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
  assert.equal(link.status, 'Choose your verified connection');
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
