import {
  type Side,
  type Position,
  other,
  replay,
  legal,
  outcome,
  apply,
  key,
  notation,
  insufficient,
  claim,
} from './rules.ts';
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, '0')).join('');
export const controls = [
  'Untimed',
  '1+0',
  '2+1',
  '3+0',
  '3+2',
  '5+0',
  '5+3',
  '10+0',
  '10+5',
  '15+10',
  '30+0',
  '60+0',
  'Custom',
  'Handicap',
];
export const ties = ['Sudden death', 'Champion advantage', 'Blitz playoff', 'Armageddon'];
export type Pair<T> = [T, T];
export type Time = { label: string; ms: Pair<number>; inc: Pair<number> };
export function control(label: string, w = 5, b = 10, inc = 0, incB = inc): Time {
  if (!controls.includes(label)) throw Error('Unknown clock');
  const [minutes = 0, extra = 0] = label.includes('+') ? label.split('+').map(Number) : [];
  const custom = label === 'Custom' || label === 'Handicap';
  const white = custom ? w : minutes,
    black = label === 'Handicap' ? b : white;
  const i = custom ? inc : extra;
  return {
    label,
    ms: [white * 60000, black * 60000],
    inc: [1000 * i, 1000 * (label === 'Handicap' ? incB : i)],
  };
}
export type Cup = { id: string; name: string; rounds: Time[]; tie: string; champion?: string };
export type Terms = {
  id: string;
  names: Pair<string>;
  time: Time;
  prefix: string[];
  parent?: string;
  cup?: Cup;
  round: number;
};
export type Result = { winner: Side | null; reason: string };
export type Chat = { id: string; ply: number; who: Side; text: string; reaction: boolean };
export type Game = Terms & {
  mode: 'local' | 'computer' | 'nearby';
  me: Side;
  level: number;
  rotate: boolean;
  peer?: string;
  line: string[];
  times: Pair<number>;
  result?: Result;
  messages: Chat[];
  muted?: boolean;
  pending?: { move: string; left: number };
  provisional?: boolean;
  void?: boolean;
  settled?: boolean;
};
export const boardStyles = ['classic', 'battle', 'three'] as const;
export type BoardStyle = (typeof boardStyles)[number];
export type Library = {
  games: Game[];
  names: Pair<string>;
  style: BoardStyle;
  speed: string;
  cleared: string[];
};
export const empty = (): Library => ({
  games: [],
  names: ['You', 'Guest'],
  style: 'classic',
  speed: 'Adaptive',
  cleared: [],
});
export const clean = (s: unknown, max = 32) =>
  typeof s === 'string'
    ? s
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, max)
    : '';
export const validId = (id: unknown) => typeof id === 'string' && /^[0-9a-f]{24}$/.test(id);
export function validTime(t: Time) {
  if (
    !t ||
    !controls.includes(t.label) ||
    !Array.isArray(t.ms) ||
    !Array.isArray(t.inc) ||
    t.ms.length !== 2 ||
    t.inc.length !== 2
  )
    return false;
  if (t.label === 'Custom' || t.label === 'Handicap')
    return (
      t.ms.every((x) => Number.isInteger(x) && x >= 60000 && x <= 10800000) &&
      t.inc.every((x) => Number.isInteger(x) && x >= 0 && x <= 60000)
    );
  const expected = control(t.label);
  return [0, 1].every((i) => expected.ms[i] === t.ms[i] && expected.inc[i] === t.inc[i]);
}
export function validTerms(t: Terms) {
  if (
    !t ||
    !validId(t.id) ||
    !Array.isArray(t.names) ||
    t.names.length !== 2 ||
    !t.names.every((n) => n && n === clean(n)) ||
    t.names[0] === t.names[1] ||
    !validTime(t.time)
  )
    return false;
  if (
    !Array.isArray(t.prefix) ||
    t.prefix.length > 600 ||
    !t.prefix.every((x) => typeof x === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x)) ||
    !Number.isInteger(t.round) ||
    t.round < 1 ||
    t.round > 999
  )
    return false;
  if (t.parent !== undefined && !validId(t.parent)) return false;
  const c = t.cup;
  if (
    c !== undefined &&
    (!c ||
      !validId(c.id) ||
      !c.name ||
      clean(c.name) !== c.name ||
      !ties.includes(c.tie) ||
      !Array.isArray(c.rounds) ||
      !c.rounds.length ||
      c.rounds.length > 21 ||
      !c.rounds.every(validTime) ||
      (c.tie === ties[1] && !t.names.includes(c.champion!)))
  )
    return false;
  try {
    const { p, positions } = replay(t.prefix);
    return !outcome(p, positions);
  } catch {
    return false;
  }
}
export function create(
  t: Terms,
  mode: Game['mode'],
  me: Side,
  level = 1,
  rotate = true,
  peer?: string,
): Game {
  if (!validTerms(t)) throw Error('Invalid game terms');
  return { ...t, mode, me, peer, level, rotate, line: [], times: [...t.time.ms], messages: [] };
}
export const history = (g: Game, ply = g.line.length) => replay([...g.prefix, ...g.line.slice(0, ply)]);
export function verdict(g: Game) {
  return !g.result
    ? 'Playing'
    : g.result.winner === null
      ? '½ – ½'
      : g.result.winner === 0
        ? '1 – 0'
        : '0 – 1';
}
export function timeout(p: Position): Result {
  const side = other(p.turn);
  return { winner: insufficient(p, side) ? null : side, reason: 'Time expired' };
}
export function play(g: Game, m: string, left: number) {
  if (g.result || !Number.isInteger(left) || left < 0) return false;
  const { p, positions } = history(g),
    t = p.turn;
  if (!legal(p).includes(m) || left > g.times[t] || (g.time.ms[t] > 0 && left === 0)) return false;
  const next = apply(p, m);
  positions.push(key(next));
  const end = outcome(next, positions);
  g.line.push(m);
  g.times[t] = left + g.time.inc[t];
  delete g.pending;
  if (end) g.result = { winner: end === 'Checkmate' ? t : null, reason: end };
  return true;
}
export function rounds(g: Game, all: Game[]) {
  return all.filter((x) => g.cup && x.cup?.id === g.cup.id && !x.void).sort((a, b) => a.round - b.round);
}
export function standing(g: Game, all: Game[]) {
  const c = g.cup!,
    list = rounds(g, all),
    points: Pair<number> = [0, 0];
  let winner = '',
    pending = false;
  for (const x of list) {
    if (x.provisional) pending = true;
    if (!x.result || x.provisional) continue;
    if (x.result.winner === null) {
      points[0] += 0.5;
      points[1] += 0.5;
    } else points[g.names[0] === x.names[x.result.winner] ? 0 : 1]++;
    if (x.round > c.rounds.length && c.tie === 'Armageddon') winner = x.names[x.result.winner ?? 1];
  }
  const remaining = Math.max(0, c.rounds.length - list.filter((x) => x.result).length);
  if (!pending && !winner) {
    if (Math.abs(points[0] - points[1]) > remaining) winner = g.names[points[0] > points[1] ? 0 : 1];
    else if (!remaining && c.tie === 'Champion advantage') winner = c.champion || '';
  }
  return { winner: pending ? '' : winner, pending, points, list };
}
export function nextGame(g: Game, replace = false): Terms {
  const c = g.cup,
    round = c ? g.round + Number(!replace) : 1;
  let time = g.time;
  if (c && !replace) {
    time =
      c.rounds[round - 1] ??
      (c.tie === 'Armageddon'
        ? control('Handicap', 5, 4)
        : c.tie === 'Blitz playoff'
          ? control('3+2')
          : g.time);
  }
  return {
    id: uid(),
    names: replace ? [...g.names] : [g.names[1], g.names[0]],
    time,
    prefix: [],
    round,
    cup: c,
  };
}
export const clockText = (ms: number) =>
  String(Math.floor(Math.ceil(ms / 1000) / 60)).padStart(2, '0') +
  ':' +
  String(Math.ceil(ms / 1000) % 60).padStart(2, '0');
export const formatTime = (t: Time) =>
  t.label === 'Handicap'
    ? t.ms.map((x, i) => x / 60000 + '+' + t.inc[i]! / 1000).join(' vs ')
    : t.label === 'Custom'
      ? t.ms[0] / 60000 + '+' + t.inc[0] / 1000
      : t.label;
export function describe(g: Game, ply = g.line.length) {
  const { p, positions, san } = history(g, ply);
  return { p, positions, san: san.slice(g.prefix.length), draw: claim(p, positions) };
}
export function moveLabel(p: Position, m: string) {
  return Math.floor(p.ply / 2 + 1) + (p.turn ? '...' : '.') + notation(p, m);
}
