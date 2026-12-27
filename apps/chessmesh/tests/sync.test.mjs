import assert from 'node:assert/strict';
import test from 'node:test';
import { control, create, play } from '../src/model.ts';
import { merge, record } from '../src/sync.ts';

const pair = (clock = '3+2') => {
  const terms = { id: 'a'.repeat(24), names: ['Ann', 'Ben'], time: control(clock), prefix: [], round: 1 };
  return [create(terms, 'nearby', 0), create(terms, 'nearby', 1)];
};
const copy = (g) => JSON.parse(JSON.stringify(record(g)));

test('a move lost with the link is adopted once, with its clock and increment', () => {
  const [a, b] = pair();
  assert(play(a, 'e2e4', 170000));
  assert.equal(merge(b, copy(a)), 'ok');
  assert.deepEqual(b.line, ['e2e4']);
  assert.deepEqual(b.times, a.times);
  assert.equal(merge(b, copy(a)), 'ok');
  assert.equal(merge(a, copy(b)), 'ok');
  assert.deepEqual([a.line, a.times], [b.line, b.times]);
});

test('interrupted clocks settle on one reading in either order', () => {
  const [a, b] = pair('5+0');
  a.times = [200000, 300000];
  b.times = [195000, 299000];
  const [first, second] = [copy(a), copy(b)];
  merge(a, second);
  merge(b, first);
  assert.deepEqual(a.times, [200000, 300000]);
  assert.deepEqual(b.times, a.times);
  merge(a, { ...copy(b), times: [9e9, 9e9] });
  assert.deepEqual(a.times, [300000, 300000]);
});

test('a phone never accepts a move made on its own behalf, an illegal move or another history', () => {
  for (const line of ['e2e4', 'e2e5', 'e2e4 e7e5']) {
    const [a] = pair('Untimed');
    assert.equal(merge(a, { ...copy(a), line }), 'split');
    assert.deepEqual(a.line, []);
  }
  const [a, b] = pair('Untimed');
  play(a, 'e2e4', 0);
  play(b, 'd2d4', 0);
  assert.equal(merge(a, copy(b)), 'split');
  assert.equal(merge(a, { ...copy(a), times: [1.5, 0] }), undefined);
});

test('players can end a game only at their own expense', () => {
  const claim = (g, result) => merge(g, { ...copy(g), result });
  const [a, b] = pair();
  claim(a, { winner: 1, reason: 'Resignation' });
  claim(a, { winner: 1, reason: 'Time expired' });
  claim(a, { winner: null, reason: 'Draw agreed' });
  claim(a, { winner: null, reason: '' });
  assert.equal(a.result, undefined);
  claim(b, { winner: 1, reason: 'Time expired' });
  assert.deepEqual(b.result, { winner: 1, reason: 'Time expired' });
  // Resigning counts even when our last move crossed it.
  play(a, 'e2e4', 170000);
  merge(a, { ...copy(b), result: { winner: 0, reason: 'Resignation' } });
  assert.deepEqual(a.result, { winner: 0, reason: 'Resignation' });
});

test('clocks come off only after this phone asked', () => {
  const [a, b] = pair();
  b.time = control('Untimed');
  b.times = [0, 0];
  assert.equal(merge(a, copy(b)), 'split');
  assert.equal(merge(a, copy(b), 'Untimed'), 'ok');
  assert.equal(a.time.label, 'Untimed');
});
