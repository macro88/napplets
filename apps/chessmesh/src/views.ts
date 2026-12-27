import { icon, portrait, man } from './art.ts';
import type { Resumption } from './resume.ts';
import { type Position, type Side, side, colour, name, square, replay, legal, check } from './rules.ts';
import {
  type Game,
  type Library,
  type BoardStyle,
  boardStyles,
  type Terms,
  type Pair,
  controls,
  ties,
  control,
  formatTime,
  verdict,
  standing,
  clean,
  uid,
} from './model.ts';
export const esc = (s: unknown) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export const btn = (id: string, label: string, cls = 'secondary') =>
  '<button type="button" class="' + cls + '" data-act="' + esc(id) + '">' + label + '</button>';
export const primary = (id: string, label: string) => btn(id, label, 'primary');
export const quiet = (id: string, label: string) => btn(id, label, 'quiet');
export const nav = (id: string, label: string, i: string) =>
  '<button type="button" class="nav" aria-label="' +
  esc(label) +
  '" data-act="' +
  esc(id) +
  '">' +
  icon(i) +
  '</button>';
export const head = (title: string, action = 'back', extra = '') =>
  '<header>' +
  nav(action, 'Back', 'left') +
  '<strong>' +
  esc(title) +
  '</strong>' +
  (extra || '<span></span>') +
  '</header>';
export const band = () => '<div class="banner"><img alt="" data-cover></div>';
export const center = (content: string) => '<div class="center">' + content + '</div>';
export const wrap = (content: string) => '<div class="stack">' + content + '</div>';
export const row = (id: string, title: string, detail: string, ic: string, end = '') =>
  btn(
    id,
    '<span class="face">' +
      (ic.length === 1 ? man(ic, true, 44) : icon(ic, 24)) +
      '</span><span><b>' +
      esc(title) +
      '</b><small>' +
      esc(detail) +
      '</small></span><strong>' +
      esc(end) +
      '</strong>' +
      icon('right', 17),
    'choice',
  );
export const segment = (key: string, labels: string[], which: number) =>
  '<div class="segment">' +
  labels
    .map(
      (x, i) =>
        '<button type="button" aria-pressed="' +
        (which === i) +
        '" data-act="' +
        key +
        ':' +
        i +
        '">' +
        esc(x) +
        '</button>',
    )
    .join('') +
  '</div>';
export const boardSwitcher = (style: BoardStyle) =>
  segment('board', ['Classic', 'Battle', 'Battle 3D'], boardStyles.indexOf(style));
export const tabs = (page: string) =>
  '<div class="navtabs">' +
  ['Play', 'Series', 'History']
    .map(
      (x, i) =>
        '<button data-act="tab:' +
        i +
        '" aria-pressed="' +
        (page === ['home', 'cup', 'history'][i]) +
        '">' +
        x +
        '</button>',
    )
    .join('') +
  '</div>';
function progress(g: Game) {
  const ply = g.prefix.length + g.line.length;
  return 'Move ' + (1 + Math.floor(ply / 2)) + ' · ' + (ply % 2 ? 'Black' : 'White') + ' to play';
}
export function entries(games: Game[]) {
  return games
    .map((g) =>
      row(
        'open:' + g.id,
        g.names.join(' vs '),
        [
          formatTime(g.time),
          g.cup?.name,
          g.void ? 'Voided' : g.provisional ? 'Pending confirmation' : g.result?.reason || 'Resume',
          g.mode === 'nearby' && !g.result && !g.void ? progress(g) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        g.me ? 'N' : 'n',
        g.result ? verdict(g) : '',
      ),
    )
    .join('');
}
export function home(lib: Library, page: string) {
  const recent = lib.games.filter((g) => !g.void);
  if (page === 'history')
    return (
      tabs(page) +
      wrap(
        '<h2>Games</h2>' +
          (lib.games.length
            ? '<div>' + entries(lib.games) + '</div>'
            : '<p>No games yet.</p>' + quiet('home', 'Start playing')),
      )
    );
  if (page === 'cup') {
    const cups = recent.filter((x, i) => x.cup && recent.findIndex((y) => y.cup?.id === x.cup?.id) === i);
    return (
      tabs(page) +
      band() +
      wrap(
        '<div class="portrait-row"><div class="portrait">' +
          icon('cup', 48) +
          '</div></div><h1>Series</h1>' +
          primary('newcup', 'Start a series') +
          '<div>' +
          cups
            .map((g) => {
              const s = standing(g, lib.games);
              return row(
                'series:' + g.id,
                g.cup!.name,
                s.winner
                  ? 'Champion · ' + s.winner
                  : s.pending
                    ? 'Awaiting confirmation'
                    : g.names.join(' vs '),
                'cup',
                s.points.join(' – '),
              );
            })
            .join('') +
          '</div>',
      )
    );
  }
  return (
    tabs(page) +
    '<div class="home"><div>' +
    band() +
    wrap(
      primary('near', icon('wifi') + ' Play nearby') +
        '<div>' +
        row('local', 'Pass and Play', 'Share this phone', 'people') +
        row('computer', 'Play the computer', 'Choose a difficulty', 'cpu') +
        row('newcup', 'Start a series', 'Keep score across games', 'cup') +
        '</div>',
    ) +
    '</div>' +
    wrap(
      '<div class="spread"><h2>Recent games</h2>' +
        quiet('tab:2', 'See all') +
        '</div>' +
        (recent.length
          ? '<div>' + entries(recent.slice(0, 4)) + '</div>'
          : '<p class="muted">Your games will appear here.</p>') +
        (!recent.length ? '<div class="wideIntro">' + portrait('N', 96) + portrait('n', 96) + '</div>' : ''),
    ) +
    '</div>'
  );
}
export const select = (id: string, label: string, values: string[], value: string) =>
  '<label>' +
  esc(label) +
  '<select name="' +
  id +
  '">' +
  values.map((x) => '<option ' + (x === value ? 'selected' : '') + '>' + esc(x) + '</option>').join('') +
  '</select></label>';
export const field = (id: string, label: string, value: string, max = 32) =>
  '<label>' +
  esc(label) +
  '<input name="' +
  id +
  '" value="' +
  esc(value) +
  '" maxlength="' +
  max +
  '" required></label>';
const number = (id: string, label: string, value: number, min = 1, max = 180) =>
  '<label>' +
  label +
  '<input name="' +
  id +
  '" type="number" required min="' +
  min +
  '" max="' +
  max +
  '" value="' +
  value +
  '"></label>';
export type Setup = {
  mode: Game['mode'];
  names: Pair<string>;
  me: Side;
  level: number;
  rotate: boolean;
  clock: string;
  cup: boolean;
  count: number;
  title: string;
  tie: string;
  plan: string[];
  prefix: string[];
  parent?: string;
  original?: Side;
  fixed?: Terms;
  /** An unfinished game against the connected player. */
  resume?: Resumption;
  w: number;
  b: number;
  inc: number;
  incB: number;
};
export const setup = (mode: Game['mode'], lib: Library): Setup => ({
  mode,
  names: [lib.names[0], mode === 'computer' ? 'Computer' : lib.names[1]],
  me: 0,
  level: 1,
  rotate: true,
  clock: 'Untimed',
  cup: false,
  count: 5,
  title: 'Series',
  tie: ties[0]!,
  plan: [],
  prefix: [],
  w: 5,
  b: 10,
  inc: 0,
  incB: 0,
});
export function readSetup(s: Setup, f: HTMLFormElement) {
  const data = new FormData(f);
  for (const [id, v] of data) {
    const x = String(v);
    if (id === 'first' || id === 'second') s.names[id === 'first' ? 0 : 1] = clean(x);
    else if (id === 'title' || id === 'clock' || id === 'tie') s[id] = clean(x);
    else if (id === 'w' || id === 'b' || id === 'inc' || id === 'incB' || id === 'count') s[id] = Number(x);
    else if (id.startsWith('round')) s.plan[+id.slice(5)] = x === 'Default' ? '' : x;
  }
}
function champion(s: Setup, lib: Library) {
  for (const g of lib.games)
    if (g.cup && g.names.every((n) => s.names.includes(n))) {
      const win = standing(g, lib.games).winner;
      if (win) return win;
    }
}
export function terms(s: Setup, lib: Library): Terms {
  if (s.fixed) return s.fixed;
  const time = (label: string) => control(label, s.w, s.b, s.inc, s.incB);
  return {
    id: uid(),
    names: s.me ? [s.names[1], s.names[0]] : [...s.names],
    time: time(s.cup ? s.plan[0] || s.clock : s.clock),
    prefix: s.prefix,
    parent: s.parent,
    round: 1,
    cup: s.cup
      ? {
          id: uid(),
          name: s.title,
          tie: s.tie,
          champion: champion(s, lib),
          rounds: Array.from({ length: s.count }, (_, i) => time(s.plan[i] || s.clock)),
        }
      : undefined,
  };
}
export function versus(names: Pair<string>, score = 'vs') {
  return (
    '<div class="versus">' +
    center(portrait('N', 70) + '<b>' + esc(names[0]) + '</b><small>White</small>') +
    '<strong>' +
    esc(score) +
    '</strong>' +
    center(portrait('n', 70) + '<b>' + esc(names[1]) + '</b><small>Black</small>') +
    '</div>'
  );
}
export function summary(t: Terms) {
  return (
    versus(t.names) +
    '<p>' +
    esc(formatTime(t.time)) +
    (t.cup
      ? ' · ' +
        esc(t.cup.name) +
        ' · Round ' +
        t.round +
        ' of ' +
        t.cup.rounds.length +
        ' · ' +
        esc(t.cup.tie) +
        '<br>' +
        t.cup.rounds.map(formatTime).map(esc).join(' / ')
      : '') +
    '</p>'
  );
}
export function setupForm(s: Setup, lib: Library) {
  const saved = lib.games.find((g) => g.id === s.resume?.id);
  const online = s.mode === 'nearby',
    cpu = s.mode === 'computer';
  const title = s.parent
    ? 'Prove It'
    : online
      ? 'Play nearby'
      : s.cup
        ? 'Series'
        : cpu
          ? 'Play the computer'
          : 'Pass and Play';
  const custom = s.clock === 'Custom' || s.clock === 'Handicap',
    handicap = s.clock === 'Handicap';
  const intro = online
    ? center(
        portrait('k', 78) +
          '<h1>' +
          esc(s.names[1]) +
          '</h1><b class="positive">Connected</b>',
      ) +
      (saved
        ? row(
            'resumeGame:' + saved.id,
            'Continue your game',
            formatTime(saved.time) + ' · ' + (s.resume?.compare ? 'Compare saved moves' : progress(saved)),
            'N',
          )
        : '')
    : versus(s.me ? [s.names[1], s.names[0]] : s.names);
  const choices = cpu
    ? '<h2>Difficulty</h2>' + segment('level', ['Easy', 'Medium', 'Hard'], s.level)
    : online
      ? ''
      : '<details><summary>Local profiles</summary>' +
        field('first', 'First player', s.names[0]) +
        field('second', 'Second player', s.names[1]) +
        '</details>' +
        segment('rotate', ['Pass the phone', 'Face to face'], +!s.rotate) +
        (s.rotate ? '' : '<p class="muted">Sit opposite each other. The pieces turn to face whoever moves next.</p>');
  const style = boardSwitcher(lib.style);
  const cupOptions = s.cup
    ? field('title', 'Series name', s.title) +
      select(
        'count',
        'Rounds',
        Array.from({ length: 21 }, (_, i) => String(i + 1)),
        String(s.count),
      ) +
      select(
        'tie',
        'Tie-break',
        ties.filter((x) => x !== ties[1] || champion(s, lib)),
        s.tie,
      ) +
      '<details><summary>Clocks by round</summary>' +
      Array.from({ length: Math.min(21, s.count) }, (_, i) =>
        select(
          'round' + i,
          'Round ' + (i + 1),
          ['Default', ...controls.slice(0, -2)],
          s.plan[i] || 'Default',
        ),
      ).join('') +
      '</details>'
    : '';
  return (
    head(title) +
    '<form id="settings" class="stack">' +
    (s.parent
      ? board(replay(s.prefix).p, lib.style, !!s.me, s.prefix.at(-1)) +
        '<p>' +
        side(replay(s.prefix).p.turn) +
        ' to move · Fresh clocks</p>'
      : intro) +
    (s.fixed
      ? summary(s.fixed)
      : choices +
        (!cpu && !s.parent ? segment('cup', ['Single game', 'Series'], +s.cup) : '') +
        select('clock', 'Time control', controls, s.clock) +
        (custom
          ? number('w', handicap ? 'White minutes' : 'Minutes', s.w) +
            number('inc', handicap ? 'White increment (s)' : 'Increment (s)', s.inc, 0, 60) +
            (handicap
              ? number('b', 'Black minutes', s.b) + number('incB', 'Black increment (s)', s.incB, 0, 60)
              : '')
          : '') +
        cupOptions +
        segment(
          'colour',
          s.parent
            ? s.original
              ? ['Swap sides', 'Keep sides']
              : ['Keep sides', 'Swap sides']
            : ['Play White', 'Play Black'],
          s.me,
        )) +
    style +
    (online
      ? '<p class="muted">Each player chooses their own board.</p>'
      : cpu
        ? '<p class="muted">The computer plays on this phone. No internet needed.</p>'
        : '') +
    '<button type="button" data-act="start" class="primary">' +
    (online ? 'Challenge ' + esc(s.names[1]) : cpu ? 'Start practice' : 'Start game') +
    '</button>' +
    (online ? quiet('near', 'Choose another player') : '') +
    '</form>'
  );
}
export function board(p: Position, style: BoardStyle, flip: boolean, last = '', selected = '', live = false) {
  const moves = selected ? legal(p).filter((m) => m.startsWith(selected)) : [];
  const checked = check(p) ? p.board.indexOf(p.turn ? 'k' : 'K') : -1;
  let content = '';
  for (let j = 0; j < 64; j++) {
    const i = flip ? 63 - j : j,
      coord = square(i),
      piece = p.board.charAt(i),
      dest = moves.some((m) => m.slice(2, 4) === coord);
    const label =
      coord +
      ' ' +
      (piece === '.' ? 'empty' : side(colour(piece)) + ' ' + name(piece)) +
      (dest ? ' · legal move' : '') +
      (i === checked ? ' · check' : '');
    const cls =
      'cell ' +
      (((i >> 3) + i) % 2 ? 'walnut' : 'ivory') +
      (selected === coord ? ' picked' : '') +
      (last.slice(0, 2) === coord || last.slice(2, 4) === coord ? ' last' : '') +
      (dest ? ' target' : '') +
      (checked === i ? ' checked' : '');
    const body =
      style !== 'classic'
        ? ''
        : (piece === '.' ? '' : man(piece, false, 0)) +
          (j % 8 === 0 ? '<small>' + coord[1] + '</small>' : '') +
          (j >= 56 ? '<em>' + coord[0] + '</em>' : '');
    content += live
      ? '<button type="button" class="' +
        cls +
        '" aria-label="' +
        label +
        '" aria-pressed="' +
        (selected === coord) +
        '" data-act="sq:' +
        coord +
        '">' +
        body +
        '</button>'
      : '<div class="' + cls + '">' + body + '</div>';
  }
  if (style !== 'classic') {
    const view = esc(JSON.stringify({ p, flip, last, selected, style }));
    return (
      '<div class="board battle-board ' +
      (live ? 'live' : 'preview') +
      '" data-view="' +
      view +
      '" aria-label="Chessboard">' +
      '<div class="battle-stage" aria-hidden="true">' +
      (style === 'three' ? '<canvas class="sky"></canvas>' : '') +
      '<canvas class="game"></canvas>' +
      (style === 'three' ? '<canvas class="labels"></canvas>' : '') +
      '</div>' +
      (live ? '<div class="square-access">' + content + '</div>' : '') +
      '<div class="playback"><span role="status"></span>' +
      quiet('skip', 'Skip') +
      '</div>' +
      (style === 'three' && live ? quiet('resetCamera', 'Reset view') : '') +
      '</div>'
    );
  }
  return (
    '<div class="board ' + (live ? 'live' : 'preview') + '" aria-label="Chessboard">' + content + '</div>'
  );
}
export function moves(san: string[], offset: number) {
  return san
    .map(
      (s, i) => '<span>' + ((i + offset) % 2 ? '' : Math.floor((i + offset) / 2) + 1 + '. ') + s + '</span>',
    )
    .join(' ');
}
export function series(g: Game, lib: Library) {
  const { winner, pending, points, list } = standing(g, lib.games),
    last = list.at(-1)!;
  if (!last)
    return (
      head('Series') +
      wrap('<p>Round voided. No result has been counted.</p>' + primary('newcup', 'Start another series'))
    );
  const games = lib.games.filter(
    (x) => !x.void && !x.provisional && x.result && g.names.every((n) => x.names.includes(n)),
  );
  const wins = g.names.map(
    (n) => games.filter((x) => x.result!.winner !== null && x.names[x.result!.winner!] === n).length,
  );
  const cups = games.filter((x, i) => x.cup && games.findIndex((y) => y.cup?.id === x.cup?.id) === i);
  const titles = g.names.map((n) => cups.filter((x) => standing(x, lib.games).winner === n).length);
  return (
    head('Series') +
    band() +
    wrap(
      '<div class="portrait-row"><div class="portrait">' +
        icon('cup', 48) +
        '</div></div><h1>' +
        esc(g.cup!.name) +
        '</h1><p>Best of ' +
        g.cup!.rounds.length +
        ' · ' +
        esc(g.cup!.tie) +
        '</p>' +
        versus(g.names, points.join(' – ')) +
        (pending
          ? '<p>Confirm provisional rounds on both phones before awarding the trophy.</p>' +
            primary('syncCup', 'Review results together')
          : '') +
        (!pending && last.peer ? quiet('syncCup', 'Review one-phone results') : '') +
        (winner
          ? '<h2>🏆 ' + esc(winner) + ' wins the series</h2>'
          : last.result && (!pending || last.provisional)
            ? primary('next:' + last.id, 'Play round ' + (last.round + 1))
            : primary('open:' + last.id, 'Resume round ' + last.round)) +
        '<h2>Results</h2><div>' +
        entries([...list].reverse()) +
        '</div><h2>Lifetime head-to-head</h2><p>' +
        esc(g.names.join(' vs ')) +
        ' · ' +
        wins.join(' – ') +
        ' wins · ' +
        (games.length - wins[0]! - wins[1]!) +
        ' draws · ' +
        titles.join(' – ') +
        ' series won</p>',
    )
  );
}
