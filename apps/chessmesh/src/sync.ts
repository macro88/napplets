import { control, describe, history, play, timeout, type Game, type Pair, type Result } from './model.ts';
import { other } from './rules.ts';
/** One phone's record of a game, as sent to the other. */
export type Shared = {
  id: string;
  line: string;
  times: Pair<number>;
  untimed: boolean;
  result?: Result | null;
  hold?: boolean;
  reply?: boolean;
};
export const record = (g: Game): Shared => ({
  id: g.id,
  line: g.line.join(' '),
  times: g.times,
  untimed: !g.time.ms[0],
  result: g.result ?? null,
});
const turn = (g: Game) => (g.prefix.length + g.line.length) % 2;
const validTimes = (t: unknown): t is Pair<number> =>
  Array.isArray(t) && t.length === 2 && t.every((x) => Number.isSafeInteger(x) && x >= 0);

/** A player can only give up, run out of time or claim a draw on their own behalf. */
function accepted(g: Game, r: Result, offered: string, level: boolean): Result | undefined {
  if (r.reason === 'Resignation' && r.winner === g.me) return { winner: g.me, reason: r.reason };
  if (!level) return;
  if (r.reason === 'Time expired' && turn(g) !== g.me && g.time.ms[0]) return timeout(history(g).p);
  if (r.winner !== null || !r.reason) return;
  if (r.reason === 'Draw agreed' && offered === 'Draw') return { winner: null, reason: r.reason };
  if (r.reason === describe(g).draw) return { winner: null, reason: r.reason };
}

/**
 * Bring this phone up to date from the other phone's record.
 * Players alternate, so honest records differ by at most the last move. We adopt a move
 * only if it was theirs to make. They adopt ours the same way when they read our record.
 */
export function merge(g: Game, d: Shared, offered = ''): 'ok' | 'split' | undefined {
  if (d.id !== g.id || !validTimes(d.times) || typeof d.line !== 'string') return;
  const theirs = d.line ? d.line.split(' ') : [];
  const common = Math.min(theirs.length, g.line.length);
  if (Math.abs(theirs.length - g.line.length) > 1) return 'split';
  for (let i = 0; i < common; i++) if (theirs[i] !== g.line[i]) return 'split';
  if (d.untimed && g.time.ms[0]) {
    if (offered !== 'Untimed') return 'split';
    g.time = control('Untimed');
    g.times = [0, 0];
  }
  if (theirs.length > g.line.length && !g.result) {
    const side = other(g.me);
    if (turn(g) !== side) return 'split';
    // Their record already includes the increment.
    const left = Math.min(g.times[side], Math.max(1, d.times[side] - g.time.inc[side]));
    if (!play(g, theirs.at(-1)!, g.time.ms[side] ? left : 0)) return 'split';
  }
  const level = theirs.length === g.line.length;
  if (!level && theirs.length < g.line.length && turn(g) === g.me) return 'split';
  // Time lost to a dropped link belongs to neither player. Both keep the higher reading.
  if (level && g.time.ms[0] && !g.result)
    g.times = g.times.map((x, i) =>
      Math.min(g.time.ms[i]! + g.line.length * g.time.inc[i]!, Math.max(x, d.times[i]!)),
    ) as Pair<number>;
  if (d.result && !g.result) {
    const result = accepted(g, d.result, offered, level);
    if (result) g.result = result;
  }
  return 'ok';
}
