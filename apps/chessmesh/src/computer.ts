import { type Position, legal, apply, check, colour, capture, insufficient } from './rules.ts';
const value: Record<string, number> = { K: 0, Q: 900, R: 500, B: 326, N: 315, P: 100 };
function evaluate(p: Position) {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const piece = p.board.charAt(i);
    if (piece === '.') continue;
    const type = piece.toUpperCase(),
      c = colour(piece);
    const center = 7 - Math.abs((i % 8) - 3.5) - Math.abs((i >> 3) - 3.5);
    const bonus =
      type === 'P' ? (c ? i >> 3 : 7 - (i >> 3)) * 8 + center * 2 : type === 'K' ? -center * 4 : center * 5;
    score += (value[type]! + bonus) * (p.turn === c ? 1 : -1);
  }
  return score;
}
// Yield to input between search batches. Keep the last complete iteration.
export async function computer(p: Position, level: number, active: () => boolean, budget = 900) {
  const moves = legal(p);
  if (!moves.length) return '';
  if (level === 0) return moves[Math.floor(Math.random() * moves.length)]!;
  const first = performance.now();
  let slice = first,
    best = moves[0]!,
    nodes = 0;
  const interrupted = new Error('Interrupted');
  async function search(q: Position, depth: number, alpha: number, beta: number): Promise<number> {
    if (++nodes % 32 === 0) {
      if (performance.now() - slice > 9) {
        await new Promise((r) => setTimeout(r, 0));
        slice = performance.now();
      }
      if (!active() || performance.now() - first > budget) throw interrupted;
    }
    if (insufficient(q)) return 0;
    if (!depth && !check(q)) return evaluate(q);
    const choices = legal(q);
    if (!choices.length) return check(q) ? -100000 - depth : 0;
    if (!depth) return evaluate(q);
    choices.sort((a, b) => +capture(q, b) - +capture(q, a));
    for (const m of choices) {
      alpha = Math.max(alpha, -(await search(apply(q, m), depth - 1, -beta, -alpha)));
      if (alpha >= beta) break;
    }
    return alpha;
  }
  try {
    for (let depth = 1; depth <= (level === 1 ? 1 : 4); depth++) {
      let score = -Infinity,
        pick = best;
      moves.sort((a, b) => Number(b === best) - Number(a === best));
      for (const m of moves) {
        const next = apply(p, m);
        let v = -(await search(next, depth - 1, -Infinity, -score));
        if (level === 1 && capture(p, m)) v += 10;
        if (v > score) {
          score = v;
          pick = m;
        }
      }
      best = pick;
      if (score >= 100000) break;
    }
  } catch (e) {
    if (e !== interrupted) throw e;
  }
  return active() ? best : '';
}
