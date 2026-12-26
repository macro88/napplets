import test from 'node:test';
import assert from 'node:assert/strict';
import {
  start,
  fromFen,
  legal,
  apply,
  replay,
  check,
  claim,
  key,
  outcome,
  insufficient,
} from '../src/rules.ts';
import { control, create, nextGame, play, standing, uid, validTerms, empty, history } from '../src/model.ts';
import { computer } from '../src/computer.ts';
import { routes } from '../src/nearby.ts';
import { Saves } from '../src/saves.ts';
import { readFileSync, readdirSync } from 'node:fs';
function count(p, d) {
  return d ? legal(p).reduce((n, m) => n + count(apply(p, m), d - 1), 0) : 1;
}
const newTerms = () => ({ id: uid(), names: ['Mia', 'Finn'], time: control('3+2'), prefix: [], round: 1 });
test('perft including castling, pinned pieces and promotion', () => {
  assert.equal(count(start, 4), 197281);
  const kiwi = fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(count(kiwi, 3), 97862);
  const promote = fromFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  assert.equal(legal(promote).filter((x) => x.startsWith('a7')).length, 4);
  assert(!legal(fromFen('4k3/8/8/r4pPK/8/8/8/8 w - f6 0 1')).includes('g5f6'));
});
test('position rights, Prove It, increment once, invalid duplicate rejected', () => {
  const t = newTerms();
  t.prefix = 'e2e4 a7a6 e4e5 d7d5'.split(' ');
  const g = create(t, 'local', 1);
  assert(!play(g, 'e5e7', 150000));
  assert(play(g, 'e5d6', 179000));
  assert(!play(g, 'e5d6', 179000));
  assert.deepEqual(g.times, [181000, 180000]);
  assert.equal(history(g).san.at(-1), 'exd6');
  assert.equal(t.prefix.length, 4);
});
test('trap, stalemate, dead position and repetition', () => {
  const line = 'e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 b8c6 f3e5 g4d1 c4f7 e8e7 c3d5'.split(' ');
  const h = replay(line);
  assert.equal(h.san.at(-1), 'Nd5#');
  assert.equal(outcome(h.p, h.positions), 'Checkmate');
  assert.equal(outcome(fromFen('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1'), []), 'Stalemate');
  assert(insufficient(fromFen('7k/8/4B3/8/8/8/8/K7 w - - 0 1')));
  const r = replay('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8'.split(' '));
  assert.equal(claim(r.p, r.positions), 'Threefold repetition');
  assert.equal(outcome(r.p, Array(5).fill(key(r.p))), 'Fivefold repetition');
  assert.equal(claim({ ...start, half: 100 }, []), '50 moves');
});
test('engine responds legally and finds mate at stronger levels', async () => {
  const p = replay('f2f3 e7e5 g2g4'.split(' ')).p;
  for (const level of [0, 1, 2]) {
    const m = await computer(p, level, () => true);
    assert(legal(p).includes(m));
    if (level) assert.equal(m, 'd8h4');
  }
});
test('shared trophy waits for resolution and Armageddon preserves the game draw', () => {
  const t = newTerms();
  t.cup = { id: uid(), rounds: [t.time], tie: 'Armageddon', name: 'Cabin' };
  const g = create(t, 'local', 0);
  g.result = { winner: null, reason: 'Stalemate' };
  const a = create(nextGame(g), 'local', 1);
  assert.deepEqual(a.time.ms, [300000, 240000]);
  a.result = { winner: null, reason: 'Stalemate' };
  a.provisional = true;
  assert.equal(standing(a, [g, a]).winner, '');
  a.provisional = false;
  assert.equal(standing(a, [g, a]).winner, 'Mia');
  assert.equal(a.result.winner, null);
  a.void = true;
  assert.equal(standing(g, [g, a]).winner, '');
  assert(!validTerms({ ...t, time: { label: 'Untimed', ms: [-1, 0], inc: [1, 0] } }));
});
test('route selection excludes rooms, offline and internet peers', async () => {
  const room = 'neighborhood://group';
  const peers = ['group', 'a', 'b', 'c'].map((x, i) => ({
    address: 'neighborhood://' + x,
    reachable: i !== 2,
    link: i === 3 ? 'internet' : 'proximity',
  }));
  assert.deepEqual(
    await routes({
      list: async () => [{ id: 'group', address: room, reachable: 3 }],
      peers: async () => peers,
    }),
    [peers[1]],
  );
});
test('a failed write leaves the verified slot readable', async () => {
  const data = new Map(),
    messages = [];
  let full = false;
  const host = {
    storage: {
      getItem: async (k) => data.get(k) ?? null,
      setItem: async (k, v) => {
        if (full) throw Error();
        data.set(k, v);
      },
    },
  };
  const saves = new Saves(host, '', (s) => messages.push(s)),
    lib = empty();
  saves.save(lib);
  await saves.queue;
  lib.names[0] = 'Changed';
  full = true;
  saves.save(lib);
  await saves.queue;
  assert.match(messages.at(-1), /failed/);
  assert.equal((await saves.load()).names[0], 'You');
});
test('alpha board settings migrate without changing saved games or reviving a stale models flag', async () => {
  const g = create(newTerms(), 'local', 0);
  assert.ok(play(g, 'e2e4', g.times[0]));
  for (const [battle, models, style] of [
    [false, true, 'classic'],
    [true, false, 'battle'],
    [true, true, 'three'],
  ]) {
    const legacy = { ...empty(), style: undefined, battle, models, games: [g] };
    const storage = { getItem: async (k) => k.endsWith('.0') ? JSON.stringify(legacy) : '0' };
    const restored = await new Saves({ storage }, '', assert.fail).load();
    assert.equal(restored.style, style);
    assert.deepEqual(restored.games[0].line, ['e2e4']);
    assert.ok(!('battle' in restored) && !('models' in restored));
  }
});
test('source uses only the injected authority', () => {
  const root = new URL('../src/', import.meta.url);
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/\.[jt]s$/.test(file)) continue;
    const src = readFileSync(new URL(file, root), 'utf8');
    assert.doesNotMatch(
      src,
      /\b(?:fetch|WebSocket|XMLHttpRequest|localStorage|sessionStorage|indexedDB|postMessage|RTCPeerConnection)\b|navigator\.bluetooth|window\.nostr/,
    );
  }
});
