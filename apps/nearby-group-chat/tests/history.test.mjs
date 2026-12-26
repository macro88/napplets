import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { Chat } from '../src/chat.ts';

const rooms = ['Physics', 'Flight', 'Music'].map((name) => ({
  name, id: name, address: 'neighborhood://' + name, reachable: 1,
}));
const row = {
  event: {
    kind: 1, created_at: 1, content: 'Page 12', tags: [['t', 'room-chat']],
    pubkey: 'a'.repeat(64), id: 'b'.repeat(64),
  },
};

function fixture() {
  const reads = [];
  const streams = [];
  const host = {
    neighbor: { list: async () => rooms },
    outbox: {
      query(_filters, options) {
        const pending = Promise.withResolvers();
        reads.push({ ...pending, ...options });
        return pending.promise;
      },
      subscribe(_filters, options) {
        const stream = { ...options };
        streams.push(stream);
        return {
          on(type, callback) { stream[type] = callback; },
          close() { stream.closed(); },
        };
      },
    },
  };
  const chat = new Chat(host, 'c'.repeat(64), () => {});
  chat.rooms = rooms;
  return { chat, reads, streams };
}

test('a live room starts immediately and its history takes the next turn ahead of previews', async () => {
  const { chat, reads, streams } = fixture();
  await chat.refresh();
  assert.deepEqual(reads.map((r) => r.relays), [[rooms[0].address]]);
  chat.open('Music');
  assert.deepEqual(streams[0].relays, [rooms[2].address]);
  streams[0].event(row);
  assert.equal(chat.messages('Music')[0].text, 'Page 12');
  assert.equal(reads.length, 1);
  reads[0].resolve({ events: [] });
  await settle();
  assert.deepEqual(reads[1].relays, [rooms[2].address]);
  assert.ok(reads[1].timeoutMs > reads[0].timeoutMs);
  reads[1].resolve({ events: [row], incomplete: true });
  await settle();
  assert.equal(chat.messages('Music').length, 1);
  assert.equal(chat.readNotice, 'Some room history is unavailable.');
  assert.deepEqual(reads[2].relays, [rooms[1].address]);
  reads[2].resolve({ events: [] });
  await settle();
  assert.equal(reads.length, 3);
});

test('a preview that finishes after opening its room cannot warn the current visitor', async () => {
  const { chat, reads } = fixture();
  await chat.refresh();
  chat.open('Physics');
  reads[0].resolve({ events: [], incomplete: true });
  await settle();
  assert.equal(chat.readNotice, '');
  assert.deepEqual(reads[1].relays, [rooms[0].address]);
  chat.close();
  reads[1].resolve({ events: [], error: 'revoked' });
  await settle();
  assert.equal(chat.readNotice, '');
  assert.equal(reads.length, 2);
});

for (const outcome of ['partial', 'failed']) {
  test('reconnecting ignores a ' + outcome + ' read from the previous visit', async () => {
    const { chat, reads } = fixture();
    chat.open('Physics');
    chat.open('Physics');
    if (outcome === 'partial') reads[0].resolve({ events: [], incomplete: true });
    else reads[0].reject(Error('disconnected'));
    await settle();
    assert.equal(chat.readNotice, '');
    reads[1].resolve({ events: [row] });
    await settle();
    assert.equal(chat.messages('Physics').length, 1);
    assert.equal(chat.readNotice, '');
  });
}

test('only the latest room waits for history and current failures remain visible', async () => {
  const { chat, reads, streams } = fixture();
  chat.open('Physics');
  chat.open('Flight');
  chat.open('Music');
  reads[0].resolve({ events: [] });
  await settle();
  assert.deepEqual(reads.map((r) => r.relays), [[rooms[0].address], [rooms[2].address]]);
  reads[1].reject(Error('disconnected'));
  await settle();
  assert.equal(chat.readNotice, 'Could not load room history.');
  chat.open('Music');
  reads[2].resolve({ events: [], error: 'denied' });
  await settle();
  assert.equal(chat.readNotice, 'Some room history is unavailable.');
  chat.open('Music');
  streams.at(-1).closed();
  reads[3].resolve({ events: [], incomplete: true });
  await settle();
  assert.match(chat.readNotice, /Live updates paused/);
});
