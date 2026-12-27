import assert from 'node:assert/strict';
import test from 'node:test';
import { control, create } from '../src/model.ts';
import { resumption, unfinished } from '../src/resume.ts';
import { merge, record } from '../src/sync.ts';

const id = (n) => n.toString(16).padStart(24, '0');
const peer = 'a'.repeat(64);
const game = (n) => create({
  id: id(n), names: ['Ann', 'Ben'], time: control('Untimed'), prefix: [], round: 1,
}, 'nearby', 0, 1, false, peer);

test('only a bounded list of this opponent’s unfinished games belongs in a directed greeting', () => {
  const games = [
    { ...game(30), mode: 'local' },
    { ...game(31), result: { winner: 1, reason: 'Checkmate' } },
    { ...game(32), void: true },
    { ...game(33), peer: 'b'.repeat(64) },
    ...Array.from({length: 20}, (_, i) => game(i)),
  ];
  const hints = unfinished(games, peer);
  assert.deepEqual(hints, Array.from({length: 16}, (_, i) => [id(i), 0]));
  assert(Buffer.byteLength(JSON.stringify(hints)) < 1024);
});

test('both players see the same shortcut despite differently ordered or missing saves', () => {
  const a = [[id(8), 10], [id(1), 2], [id(2), 5]];
  const b = [[id(2), 5], [id(1), 3], [id(9), 0]];
  for (const [ours, theirs] of [[a, b], [b, a]]) {
    assert.deepEqual(resumption(ours, theirs), {id: id(1), compare: true});
  }
  assert.deepEqual(resumption(a, [[id(2), 5]]), {id: id(2), compare: false});
  assert.deepEqual(resumption(a, undefined), {id: id(8), compare: true}); // alpha.4
  assert.equal(resumption(a, []), undefined);
  assert.equal(resumption(a, [[id(5), 1]]), undefined);
});

test('a malformed hint cannot pick a game or modify its record', () => {
  const g = game(1), before = structuredClone(g);
  const ours = unfinished([g], peer);
  for (const bad of [null, {}, [id(1)], [[id(1), -1]], [[id(1), 0.5]], [[id(1), 0], [id(1), 1]],
    [[id(1), 0], ['invalid', 0]], Array.from({length: 17}, (_, i) => [id(i), 0])])
    assert.equal(resumption(ours, bad), undefined);
  g.me = 1;
  assert.equal(merge(g, { ...record(g), id: id(2), line: 'e2e4' }), undefined);
  assert.deepEqual(g, { ...before, me: 1 });
});
