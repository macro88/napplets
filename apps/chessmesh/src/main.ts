import '@napplets/family-kit/family.css';
import './styles.css';
import { applyTheme } from '@napplets/family-kit/theme';
import { runtimeHasDomain } from './domain-availability.js';
import { legal, index, colour, side, name, other, check, capture, replay, type Side } from './rules.ts';
import {
  create,
  describe,
  history,
  validTerms,
  validId,
  verdict,
  empty,
  nextGame,
  uid,
  timeout,
  play,
  clean,
  control,
  formatTime,
  clockText,
  rounds,
  type Terms,
  type Game,
  type Pair,
  type Result,
  type Chat,
} from './model.ts';
import { computer } from './computer.ts';
import { icon, man, portrait } from './art.ts';
import { stage, duration, tabletop } from './motion.ts';
import {
  head,
  wrap,
  center,
  row,
  btn,
  primary,
  quiet,
  nav,
  segment,
  select,
  home,
  setup,
  setupForm,
  readSetup,
  terms,
  board,
  moves,
  series,
  summary,
  esc,
  type Setup,
} from './views.ts';
import { Link, injected, type Message } from './nearby.ts';
import { mountView } from './mount.ts';
import { Saves } from './saves.ts';
const app = document.querySelector<HTMLElement>('#app')!;
const host = injected();
let lib = empty(),
  db: Saves | undefined,
  user = '',
  generation = 0,
  saveNotice = '',
  notice = '',
  page = 'loading';
let link: Link | undefined, config: Setup | undefined, game: Game | undefined;
let chosen = '',
  promotion: string[] = [],
  panel = '',
  flip = false,
  ply = 0,
  paused = true,
  started = 0,
  job = 0;
let incoming: Terms | undefined,
  offer: Terms | undefined,
  offerSide: Side = 0,
  waiting = false,
  trying = false;
let localReady = false,
  remoteReady = false,
  synced = false,
  ask = '',
  sentAsk = '',
  chat = false,
  peerChat = false,
  draft = '';
const replacements: Game[] = [];
let file = '',
  roundIndex = 0,
  review: Game[] = [],
  proposal = '',
  choice = '';
type Scene = { at?: number; length: number; from: string; to: string; reply?: () => void };
let animation: Scene | undefined;
let painting = 0;
const online = (g: Game) => g.mode === 'nearby';
const still = (g: Game) => game === g && page === 'game' && !g.result;
function save(erase = false) {
  db?.save(lib, erase);
}
function alertUser(s: string) {
  notice = s;
  render();
}
function closeLink() {
  link?.close();
  link = undefined;
  offer = incoming = undefined;
  waiting = false;
  trying = false;
  synced = false;
  chat = peerChat = false;
  draft = '';
  ask = sentAsk = '';
}
async function load(key: string) {
  const gen = ++generation;
  db?.close();
  closeLink();
  job++;
  paused = true;
  game = undefined;
  config = retrySetup = undefined;
  review = [];
  replacements.length = 0;
  proposal = choice = '';
  animation = undefined;
  user = key;
  notice = saveNotice = '';
  lib = empty();
  page = 'loading';
  render();
  db = new Saves(host, key, (s) => {
    if (gen === generation && saveNotice !== s) {
      saveNotice = s;
      render();
    }
  });
  const saved = await db.load();
  if (gen !== generation) return;
  lib = saved;
  go('home');
}
function go(to: string) {
  notice = '';
  chosen = panel = file = '';
  promotion = [];
  animation = undefined;
  job++;
  page = to;
  app.scrollTop = 0;
  render();
}
function leave(to = 'home') {
  review = [];
  replacements.length = 0;
  retrySetup = undefined;
  proposal = choice = '';
  if (game && still(game) && !paused) pause(true);
  closeLink();
  config = undefined;
  game = undefined;
  go(to);
}
function activeSide(g: Game): Side {
  return ((g.prefix.length + g.line.length) % 2) as Side;
}
function left(g: Game, c: Side) {
  if (g.pending && activeSide(g) === c) return g.pending.left;
  return Math.max(
    0,
    g.times[c] -
      (still(g) && !paused && activeSide(g) === c && g.time.ms[c]
        ? Math.floor(performance.now() - started)
        : 0),
  );
}
function pause(tell = false) {
  const g = game;
  if (!g || g.result) return;
  if (!paused && !g.pending) {
    const t = activeSide(g);
    g.times[t] = left(g, t);
  }
  paused = true;
  localReady = remoteReady = false;
  job++;
  animation = undefined;
  panel = chosen = '';
  promotion = [];
  save();
  if (tell && online(g)) {
    synced = false;
    void sendState(g, 'pause');
  }
  render();
}
function resume() {
  if (!game || game.result || game.pending) return;
  if (online(game) && !(localReady && remoteReady && synced)) return;
  paused = false;
  localReady = remoteReady = false;
  started = performance.now();
  notice = panel = '';
  render();
  think();
}
function show(g: Game, fresh = false) {
  game = g;
  paused = !fresh || !!g.result;
  started = performance.now();
  ply = g.line.length;
  flip = g.mode === 'local' ? g.rotate && activeSide(g) === 1 : !!g.me;
  chat = peerChat = localReady = remoteReady = false;
  draft = ask = sentAsk = '';
  synced = fresh;
  waiting = false;
  offer = incoming = undefined;
  config = undefined;
  go(g.result ? 'replay' : 'game');
  if (fresh) think();
}
function insert(g: Game) {
  if (lib.games.some((x) => x.id === g.id)) return;
  lib.games.unshift(g);
  save();
  show(g, true);
}
// Complete or skip a scene. Leaving, pausing and changing accounts discard it instead.
function endScene() {
  const scene = animation;
  animation = undefined;
  scene?.reply?.();
}
function think() {
  const g = game;
  if (!g || !still(g) || paused || g.mode !== 'computer' || activeSide(g) === g.me) return;
  // A fast computer would otherwise replace the player's capture after only 230 ms.
  // Never defer a human turn or spend a running clock on a scene.
  if (animation && !g.time.ms[0]) {
    animation.reply = think;
    return;
  }
  const id = ++job,
    valid = () => id === job && still(g) && !paused;
  setTimeout(async () => {
    if (!valid()) return;
    const m = await computer(
      history(g).p,
      g.level,
      valid,
      g.time.ms[0] ? Math.min(900, left(g, activeSide(g)) * 0.1) : 900,
    );
    if (m && valid()) move(m);
  }, 230);
}
function finish(result: Result, notify = true) {
  const g = game!;
  if (g.result || g.pending) return;
  g.result = result;
  paused = true;
  job++;
  animation = undefined;
  panel = '';
  save();
  if (online(g) && notify) void post('end', { ...stamp(g), result });
  render();
}
function commit(g: Game, m: string, ms: number) {
  const p = history(g).p;
  if (!play(g, m, ms)) return false;
  // A quiet computer reply can land while the player's scene keeps playing.
  const duel = lib.battle && capture(p, m);
  if (duel || g.result || g.mode !== 'computer' || p.turn === g.me) animation = undefined;
  if (duel) {
    const length = duration(
      lib.speed,
      g.time.ms[g.me] ? g.times[g.me] : Infinity,
      g.time.ms[g.me] > 0 && g.time.ms[g.me] <= 300000,
    );
    const enemy = p.board.charAt(index(m.slice(2)));
    if (length)
      animation = {
        length,
        from: p.board.charAt(index(m)),
        to: enemy === '.' ? (p.turn ? 'P' : 'p') : enemy,
      };
  }
  chosen = panel = file = notice = '';
  promotion = [];
  started = performance.now();
  if (g.mode === 'local' && g.rotate) flip = !!other(p.turn);
  if (g.result) paused = true;
  save();
  render();
  think();
  return true;
}
function stamp(g: Game) {
  return { id: g.id, line: g.line.join(' ') };
}
function move(m: string) {
  const g = game!;
  if (!still(g) || paused || g.pending) return;
  const t = activeSide(g),
    ms = left(g, t);
  if (g.time.ms[t] && !ms) {
    expire(g);
    return;
  }
  if (!online(g)) {
    commit(g, m, ms);
    return;
  }
  if (t !== g.me) return;
  g.pending = { move: m, left: ms };
  chosen = '';
  promotion = [];
  panel = '';
  save();
  render();
  void post('move', { ...stamp(g), ...g.pending });
  setTimeout(() => {
    if (still(g) && g.pending?.move === m && !paused) {
      pause(true);
      alertUser('Move not confirmed. Check the connection or approval request.');
    }
  }, 8000);
}
function expire(g: Game) {
  if (!online(g) || activeSide(g) === g.me) finish(timeout(history(g).p));
  else {
    pause(true);
    alertUser('Check the remaining time together.');
  }
}
function pick(coord: string) {
  const g = game!;
  if (!still(g) || paused || g.pending || promotion.length) return;
  const p = history(g).p;
  if (g.mode !== 'local' && g.me !== p.turn) return;
  const playable = legal(p),
    piece = p.board.charAt(index(coord));
  if (piece !== '.' && colour(piece) === p.turn) chosen = chosen === coord ? '' : coord;
  else if (chosen) {
    const targets = playable.filter((m) => m.startsWith(chosen + coord));
    if (targets.length > 1) promotion = targets;
    else if (targets.length === 1) {
      move(targets[0]!);
      return;
    } else notice = 'Select a legal destination.';
  }
  file = '';
  render();
}
function beginSearch(resume?: Game, previousAddress = resume ? link?.lastAddress : undefined) {
  closeLink();

  if (!resume) {
    game = undefined;
    go('near');
  }
  const l: Link = new Link(
    host,
    user,
    resume ? resume.names[resume.me] : lib.names[0] === 'You' ? 'Player ' + user.slice(0, 4) : lib.names[0],
    () => {
      if (link !== l) return;
      if (l.connected && resume && !trying) {
        trying = true;
        if (retrySetup) {
          config = retrySetup;
          retrySetup = undefined;
          go('setup');
        } else if (resume.provisional || (resume.cup && page === 'series')) {
          void shareCup(resume);
        } else void sendState(resume, 'sync');
      } else if (l.connected && page === 'near' && !config) {
        config = setup('nearby', lib);
        config.cup = cupIntent;
        config.names[0] = lib.names[0] === 'You' ? 'Player ' + user.slice(0, 4) : lib.names[0];
        config.names[1] = l.name === config.names[0] ? 'Opponent' : l.name;
        go('setup');
      }
      render();
    },
    () => {
      if (link !== l) return;
      trying = synced = chat = peerChat = false;
      offer = incoming = undefined;
      waiting = false;
      draft = '';
      if (game && still(game)) {
        pause();
        notice = 'Connection lost. Reconnecting…';
        const current = game;
        setTimeout(() => {
          if (link === l && game === current) beginSearch(current, l.lastAddress);
        }, 0);
      } else {
        config = undefined;
        go('near');
      }
    },
    receive,
    resume?.peer,
    previousAddress,
  );
  link = l;
  void l.start();
  render();
}
async function post(type: string, value: unknown) {
  const l = link;
  if (!l || !l.connected) return false;
  const ok = await l.send(type, value);
  if (!ok && link === l) {
    if (game && still(game) && type !== 'chat') {
      pause();
      if (type === 'move') void sendState(game, 'pause');
    }
    waiting = false;
    alertUser('Delivery unconfirmed. Check the connection and any approval request.');
  }
  return ok && link === l;
}
async function sendState(g: Game, type: string) {
  return post(type, { ...stamp(g), times: g.times, pending: g.pending ?? null, untimed: !g.time.ms[0] });
}
function challenge(t: Terms, me: Side) {
  if (!link?.connected) {
    alertUser('Reconnect to your opponent.');
    return;
  }
  offer = t;
  offerSide = me;
  waiting = true;
  void post('challenge', { terms: t, side: me });
  render();
}
function canStart(t: Terms) {
  if (!validTerms(t) || lib.games.some((x) => x.id === t.id)) return false;
  if (t.cup) {
    const series = lib.games.filter((x) => x.cup?.id === t.cup?.id);
    if (series.some((x) => x.peer !== link?.remote || (!x.void && x.round === t.round))) return false;
  }
  if (t.parent) {
    const parent = lib.games.find((x) => x.id === t.parent && x.result && x.peer === link?.remote);
    if (
      !parent ||
      t.prefix.length >= parent.prefix.length + parent.line.length ||
      !t.prefix.every((m, i) => m === [...parent.prefix, ...parent.line][i])
    )
      return false;
  }
  return true;
}
async function accept() {
  const t = incoming,
    l = link;
  if (!t || !l || waiting || !canStart(t)) return;
  waiting = true;
  render();
  if ((await post('accept', { id: t.id })) && incoming === t && link === l)
    insert(create(t, 'nearby', offerSide, 1, false, l.remote));
}
function receive({ type, data, sender }: Message) {
  if (!data || typeof data !== 'object' || !link?.connected) return;
  const d = data as Record<string, unknown>;
  if (type === 'challenge') {
    const t = d.terms as Terms;
    if ((game && !game.result && page !== 'await') || !canStart(t) || (d.side !== 0 && d.side !== 1)) return;
    if (incoming || (offer && offer.id < t.id)) return;
    offer = undefined;
    incoming = t;
    offerSide = other(d.side);
    waiting = false;
    go('incoming');
    return;
  }
  if (type === 'decline' && (offer?.id === d.id || incoming?.id === d.id)) {
    offer = incoming = undefined;
    waiting = false;
    go(config ? 'setup' : 'near');
    alertUser('Challenge closed.');
    return;
  }
  if (type === 'accept' && offer && waiting && offer.id === d.id) {
    insert(create(offer, 'nearby', offerSide, 1, false, sender));
    return;
  }
  const g = game;
  if (!g || g.peer !== sender) return;
  if (type === 'series') {
    readCup(g, d);
    return;
  }
  if (type === 'vote') {
    voteReceived(d);
    return;
  }
  if (d.id !== g.id || !online(g)) return;
  if (type === 'sync' || type === 'pause' || type === 'state') {
    if (
      !Array.isArray(d.times) ||
      d.times.length !== 2 ||
      !d.times.every((x) => Number.isSafeInteger(x) && x >= 0) ||
      typeof d.line !== 'string'
    )
      return;
    if (!paused) pause();
    const matching = d.line === stamp(g).line;
    if (!matching && g.pending && d.line === [...g.line, g.pending.move].join(' '))
      commit(g, g.pending.move, g.pending.left);
    if (d.line !== stamp(g).line) {
      synced = false;
      if (type !== 'state') void sendState(g, 'state');
      alertUser('Move histories differ. Check the last confirmed move.');
      return;
    }
    if (g.pending && !d.pending && type === 'state') {
      delete g.pending;
      void sendState(g, 'sync');
    }
    // On interruption, discard disputed elapsed time and show the same pair before Ready.
    g.times = g.times.map((x, i) =>
      Math.min(g.time.ms[i]! + g.line.length * g.time.inc[i]!, Math.max(x, Number((d.times as number[])[i]))),
    ) as Pair<number>;
    synced = !g.pending && !d.pending && d.untimed === !g.time.ms[0];
    if (type !== 'state') void sendState(g, 'state');
    save();
    render();
    return;
  }
  if (type === 'move') {
    if (typeof d.move !== 'string' || typeof d.left !== 'number' || g.result) return;
    if (g.line.at(-1) === d.move && g.line.slice(0, -1).join(' ') === d.line) {
      void post('ack', stamp(g));
      return;
    }
    if (paused || g.pending || activeSide(g) === g.me || stamp(g).line !== d.line) return;
    if (commit(g, d.move, d.left)) void post('ack', stamp(g));
    return;
  }
  if (type === 'ack' && g.pending && [...g.line, g.pending.move].join(' ') === d.line) {
    commit(g, g.pending.move, g.pending.left);
    if (paused) void sendState(g, 'sync');
    return;
  }
  if (type === 'chatOn') {
    peerChat = true;
    render();
    return;
  }
  if (type === 'chatOff') {
    peerChat = false;
    render();
    return;
  }
  if (
    type === 'chat' &&
    chat &&
    peerChat &&
    validId(d.token) &&
    !lib.cleared.includes(String(d.token)) &&
    !g.messages.some((x) => x.id === d.token) &&
    Number.isInteger(d.ply) &&
    Number(d.ply) >= 0 &&
    Number(d.ply) <= g.line.length
  ) {
    const text = clean(d.text, 240);
    if (!text) return;
    const reaction = d.reaction === true;
    g.messages.push({ id: String(d.token), text, reaction, ply: Number(d.ply), who: other(g.me) });
    save();
    if (!reaction || !g.muted) {
      notice = g.names[other(g.me)] + ' · ' + text;
      render();
    }
    return;
  }
  if (stamp(g).line !== d.line || g.result) return;
  if (type === 'ready' && paused && synced) {
    remoteReady = true;
    if (localReady) resume();
    else render();
  }
  if (type === 'ask' && (d.what === 'Untimed' || d.what === 'Draw')) {
    ask = d.what;
    render();
  }
  if (type === 'agree' && sentAsk && d.what === sentAsk) {
    resolveAsk(sentAsk);
    sentAsk = '';
  }
  if (type === 'refuse') {
    sentAsk = '';
    alertUser('Offer declined.');
  }
  if (type === 'end') {
    const r = d.result as Result;
    if (!r) return;
    if (r.reason === 'Resignation' && r.winner === g.me) finish(r, false);
    if (r.reason === 'Time expired' && activeSide(g) !== g.me && g.time.ms[0])
      finish(timeout(history(g).p), false);
    const draw = describe(g).draw;
    if (draw && r.reason === draw) finish({ winner: null, reason: draw }, false);
  }
}
function resolveAsk(value: string) {
  if (value === 'Draw') finish({ reason: 'Draw agreed', winner: null }, false);
  else {
    game!.time = control('Untimed');
    game!.times = [0, 0];
    pause();
    synced = true;
    render();
  }
}
async function sendChat(text: string, reaction = false) {
  const g = game!;
  text = clean(text, 240);
  if (!text || !chat || !peerChat) return;
  const message: Chat = { id: uid(), text, reaction, who: g.me, ply: g.line.length };
  if (
    (await post('chat', { id: g.id, token: message.id, text, reaction, ply: message.ply })) &&
    game === g &&
    chat
  ) {
    g.messages.push(message);
    draft = '';
    notice = '';
    save();
    render();
  }
}
// One-phone branches carry moves and results only. Do not transfer either transcript.
async function shareCup(g: Game) {
  const items = rounds(g, lib.games).filter((x) => x.provisional && x.result);
  if (!items.length) {
    await post('series', { cup: g.cup?.id, request: true });
    return;
  }
  review = items;
  proposal = choice = '';
  roundIndex = 0;
  await post('series', {
    cup: g.cup?.id,
    items: items.map((x) => ({
      id: x.id,
      names: x.names,
      time: x.time,
      round: x.round,
      line: x.line,
      result: x.result,
    })),
  });
  if (game === g) go('review');
}
function readCup(g: Game, d: Record<string, unknown>) {
  if (!g.cup || d.cup !== g.cup.id) return;
  if (d.request) {
    if (!review.length && rounds(g, lib.games).some((x) => x.provisional && x.result)) void shareCup(g);
    return;
  }
  if (!Array.isArray(d.items) || !d.items.length || d.items.length > 32 || !paused || review.length) return;
  const candidates: Game[] = [];
  try {
    for (const item of d.items) {
      const t: Terms = {
        id: item.id,
        names: item.names,
        time: item.time,
        prefix: [],
        round: item.round,
        cup: g.cup,
      };
      if (
        !validTerms(t) ||
        !t.names.every((n) => g.names.includes(n)) ||
        !Array.isArray(item.line) ||
        item.line.length > 600
      )
        return;
      const old = lib.games.find((x) => x.id === t.id);
      if (
        old &&
        (old.settled ||
          old.void ||
          old.cup?.id !== g.cup.id ||
          old.peer !== g.peer ||
          !old.line.every((m, i) => item.line[i] === m))
      )
        return;
      if (lib.games.some((x) => x.id !== t.id && !x.void && x.cup?.id === g.cup!.id && x.round === t.round))
        return;
      if (candidates.some((x) => x.id === t.id || x.round === t.round)) return;
      const x = create(t, 'local', t.names[0] === g.names[g.me] ? 0 : 1, 1, true, g.peer);
      x.line = item.line;
      history(x);
      if (!item.result || ![0, 1, null].includes(item.result.winner) || !clean(item.result.reason)) return;
      x.result = { winner: item.result.winner, reason: clean(item.result.reason) };
      x.provisional = true;
      x.messages = old?.messages ?? [];
      candidates.push(x);
    }
  } catch {
    return;
  }
  review = candidates;
  proposal = choice = '';
  roundIndex = 0;
  go('review');
}
function voteReceived(d: Record<string, unknown>) {
  const x = review[roundIndex];
  if (page !== 'review' || !x || d.id !== x.id || !['Accept', 'Void', 'Replace'].includes(String(d.vote)))
    return;
  proposal = String(d.vote);
  resolveVote();
}
function resolveVote() {
  const x = review[roundIndex]!;
  if (!proposal || choice !== proposal) {
    render();
    return;
  }
  x.provisional = false;
  x.mode = 'nearby';
  x.rotate = false;
  x.settled = true;
  x.void = choice !== 'Accept';
  const existing = lib.games.findIndex((g) => g.id === x.id);
  if (existing >= 0) lib.games.splice(existing, 1);
  lib.games.unshift(x);
  game = x;
  save();
  if (choice === 'Replace') replacements.push(x);

  proposal = choice = '';
  roundIndex++;
  if (review[roundIndex]) render();
  else {
    review = [];
    if (replacements.length) {
      const target = replacements.shift()!;
      go('await');
      if (target.me === 0) challenge(nextGame(target, true), 0);
    } else go('series');
  }
}
function reviewScreen() {
  const x = review[roundIndex]!;
  const here = Math.min(ply, x.line.length);
  return (
    head('Review round ' + x.round) +
    wrap(
      '<h2>' +
        esc(x.names.join(' vs ')) +
        ' · ' +
        verdict(x) +
        '</h2><p>' +
        esc(x.result?.reason) +
        ' · Provisional</p>' +
        board(history(x, here).p, lib.battle, false, x.line[here - 1]) +
        steps(x, here) +
        '<p>Both players must choose the same outcome. ' +
        (proposal ? 'Opponent chose ' + esc(proposal) + '.' : '') +
        (choice ? ' You chose ' + esc(choice) + '.' : '') +
        '</p>' +
        ['Accept', 'Void', 'Replace']
          .map((x) => btn('vote:' + x, x + ' round', choice === x ? 'primary' : 'secondary'))
          .join(''),
    )
  );
}
function steps(g: Game, n: number) {
  return (
    '<div class="spread">' +
    nav('step:-1', 'Previous move', 'left') +
    '<span>Move ' +
    n +
    ' of ' +
    g.line.length +
    '</span>' +
    nav('step:1', 'Next move', 'right') +
    '</div><input aria-label="Replay move" type="range" min="0" max="' +
    g.line.length +
    '" value="' +
    n +
    '" id="ply">'
  );
}
function transcript(g: Game, n: number) {
  return g.messages
    .filter((m) => m.ply <= n && (!m.reaction || !g.muted))
    .map(
      (m) =>
        '<div class="message ' +
        (m.reaction ? 'reaction' : '') +
        '">' +
        portrait(m.who ? 'p' : 'P', 38) +
        '<p><b>' +
        esc(g.names[m.who]) +
        '</b> <small>· ' +
        m.ply +
        '</small><br>' +
        esc(m.text) +
        '</p></div>',
    )
    .join('');
}
function replayScreen(g: Game) {
  const state = describe(g, ply);
  return (
    head('Replay · ' + verdict(g)) +
    wrap(
      '<p>' +
        esc(g.names.join(' vs ')) +
        ' · ' +
        esc(g.result?.reason) +
        '</p>' +
        board(state.p, lib.battle, flip, g.line[ply - 1]) +
        steps(g, ply) +
        '<div class="notation">' +
        moves(state.san, g.prefix.length) +
        '</div>' +
        transcript(g, ply) +
        (ply < g.line.length && !g.void ? primary('prove', 'Prove It from here') : '') +
        (g.cup ? btn('series:' + g.id, 'Flight Cup') : btn('rematch', 'Rematch · Swap colours')) +
        (g.messages.length ? quiet('clear', 'Clear chat on this phone') : '') +
        (g.parent ? quiet('open:' + g.parent, 'Original game') : ''),
    )
  );
}
function messages(g: Game) {
  if (!chat)
    return (
      '<h2>Use direct chat?</h2><p>End-to-end encryption is unavailable. Messages and reactions go directly to the other phone. Either player can keep or share a copy.</p>' +
      primary('close', 'Keep chat off') +
      btn('chatOn', 'Allow direct chat for this game')
    );
  return (
    '<div class="spread"><small>No end-to-end encryption</small>' +
    quiet('mute', g.muted ? 'Unmute reactions' : 'Mute reactions') +
    '</div>' +
    transcript(g, g.line.length) +
    (peerChat
      ? '<form id="chat"><input maxlength="240" name="message" value="' +
        esc(draft) +
        '" placeholder="Message opponent" aria-label="Message opponent" required><button type="button" data-act="send" class="primary" aria-label="Send">' +
        icon('send') +
        '</button></form><div class="tools">' +
        ['👏', '💀', '⚔️', 'Watch your queen.', 'Go on then.']
          .map((x, i) => quiet('react:' + i, x))
          .join('') +
        '</div>'
      : '<p>Waiting for the other player to allow direct chat.</p>') +
    quiet('chatOff', 'Turn chat off') +
    quiet('clear', 'Clear chat on this phone')
  );
}
function player(g: Game, c: Side) {
  const active = activeSide(g) === c && !g.result;
  return (
    '<div class="player">' +
    portrait(c ? 'n' : 'N') +
    '<div><b>' +
    esc(g.names[c]) +
    '</b><small class="' +
    (active ? 'accent' : '') +
    '">' +
    side(c) +
    (active ? ' to move' : '') +
    '</small></div><strong data-time="' +
    c +
    '" class="' +
    (active ? 'accent' : '') +
    '">' +
    (g.time.ms[c] ? clockText(left(g, c)) : '∞') +
    '</strong></div>'
  );
}
function pausedView(g: Game) {
  const peer = online(g);
  return (
    head('Game paused', 'home') +
    wrap(
      '<div class="spread">' +
        player(g, 0) +
        player(g, 1) +
        '</div>' +
        board(history(g).p, lib.battle, flip, g.line.at(-1)) +
        '<h2>' +
        (g.pending ? 'Move not confirmed' : 'Both clocks are paused') +
        '</h2>' +
        (peer
          ? '<p>' +
            esc(
              link?.connected
                ? synced
                  ? remoteReady
                    ? 'Your opponent is ready.'
                    : 'Both players must be ready.'
                  : 'Check the last confirmed position together.'
                : link?.status || 'Reconnect to continue.',
            ) +
            '</p>' +
            connectionChoices() +
            (synced && !g.pending
              ? primary('ready', localReady ? 'Waiting for opponent' : 'Ready')
              : primary('reconnect', 'Check move status')) +
            (g.time.ms[0] ? btn('untimed', 'Offer untimed play') : '') +
            btn('switch', 'Continue on this phone')
          : primary('resume', 'Resume game')) +
        quiet('home', 'Leave game'),
    )
  );
}
function toolbar(g: Game) {
  return (
    '<div class="tools">' +
    (online(g) ? btn('chat', icon('chat') + 'Chat', 'tool') : '') +
    btn('moves', icon('list') + 'Moves', 'tool') +
    btn('pause', icon('pause') + 'Pause', 'tool') +
    btn('options', icon('dial') + 'Options', 'tool') +
    '</div>'
  );
}
function battleScene() {
  return '<div class="scene"><canvas width="960" height="356"></canvas>' + quiet('skip', 'Skip') + '</div>';
}

function resultScreen(g: Game, state: ReturnType<typeof describe>) {
  const { reason, winner } = g.result!;
  const outcome = winner === null ? 'Draw'
    : g.mode === 'local' ? side(winner) + ' wins'
    : winner === g.me ? 'You win'
    : g.mode === 'computer' ? 'Computer wins' : 'You lose';
  const last = state.san.at(-1);
  const detail = winner === null
    ? reason === 'Stalemate' ? side(state.p.turn) + ' has no legal move and is not in check.' : ''
    : g.names[winner] + ' · ' + side(winner);
  return (
    '<div class="result">' +
      '<div class="outcome">' +
        '<h1 tabindex="-1" aria-describedby="result-summary">' + esc(reason) + '</h1>' +
        '<div id="result-summary" role="status"><strong>' + outcome + '</strong>' +
        '<span>' + verdict(g) + '</span></div>' +
        (detail ? '<p>' + esc(detail) + '</p>' : '') +
      '</div>' +
      '<div class="final-position">' +
        (animation ? battleScene() : board(state.p, lib.battle, flip, g.line.at(-1))) +
        (last ? '<p>Last move <b>' + esc(last) + '</b></p>' : '') +
      '</div>' +
      '<div class="result-actions">' +
        primary('replay', 'Review game') +
        (g.cup ? btn('series:' + g.id, 'Flight Cup') : btn('rematch', 'Rematch · Swap colours')) +
        quiet('home', 'Back to home') +
      '</div>' +
    '</div>'
  );
}
function contents(g: Game) {
  const state = describe(g),
    p = state.p,
    top: Side = flip ? 0 : 1;
  if (g.result) return resultScreen(g, state);
  if (ask)
    return (
      head('Offer') +
      wrap(
        '<h2>' +
          (ask === 'Draw' ? 'Agree to a draw?' : 'Switch to untimed play?') +
          '</h2>' +
          primary('agree', 'Accept') +
          btn('refuse', 'Decline'),
      )
    );
  if (panel === 'switch')
    return (
      head('Pass and Play', 'close') +
      wrap(
        '<h2>Finish on this phone?</h2><p>Continue from the last agreed position. Any shared Cup results need confirmation on both phones.</p>' +
          board(p, false, false, g.line.at(-1)) +
          primary('continue', 'Switch to Pass and Play') +
          btn('close', 'Keep waiting'),
      )
    );
  if (paused && !g.result) return pausedView(g);
  if (panel === 'options')
    return (
      head('Game options', 'close') +
      wrap(
        segment('board', ['Classic', 'Battle'], +lib.battle) +
          select(
            'models',
            'Battle pieces',
            ['Illustrated', '3D models'],
            lib.models ? '3D models' : 'Illustrated',
          ) +
          select('speed', 'Animation speed', ['Adaptive', 'Cinematic', 'Instant'], lib.speed) +
          '<p>Captures never stop a clock. Adaptive shortens them as time runs down.</p>' +
          btn('flip', 'Flip board') +
          btn('picker', 'Choose a square') +
          (state.draw ? btn('claim', 'Claim ' + state.draw) : '') +
          (g.mode === 'computer' ? '' : btn('draw', 'Offer draw')) +
          btn('resign', 'Resign') +
          primary('close', 'Back to game'),
      )
    );
  if (panel === 'resign' || panel === 'draw')
    return (
      head('Confirm', 'close') +
      wrap(
        '<h2>' +
          (panel === 'resign' ? 'Resign this game?' : 'Do both players agree to a draw?') +
          '</h2>' +
          primary('confirm', 'Confirm') +
          btn('close', 'Cancel'),
      )
    );
  if (panel === 'chat' || panel === 'moves')
    return (
      head(panel === 'chat' ? 'Game chat' : 'Moves', 'close') +
      wrap(
        player(g, top) +
          board(p, lib.battle, flip, g.line.at(-1)) +
          player(g, other(top)) +
          (panel === 'chat' ? messages(g) : '<p>' + moves(state.san, g.prefix.length) + '</p>') +
          quiet('close', 'Back to game'),
      )
    );
  const switcher = segment('board', ['Classic', 'Battle'], +lib.battle);
  const pickSquares =
    '<div class="picker ' +
    (panel === 'picker' ? 'visible' : '') +
    '"><p>' +
    (chosen ? chosen + ' selected. Choose a destination.' : 'Select a piece by file and rank.') +
    '</p><div class="tools">' +
    [...(file ? '12345678' : 'abcdefgh')].map((x) => btn(file ? 'sq:' + file + x : 'file:' + x, x)).join('') +
    '</div>' +
    quiet('resetPicker', 'Reset selection') +
    '</div>';
  const special = promotion.length
    ? '<div class="promote" role="dialog" aria-label="Choose promotion">' +
      promotion
        .map((m) =>
          btn('promote:' + m, man(p.turn ? m.charAt(4) : m.charAt(4).toUpperCase()) + name(m.charAt(4))),
        )
        .join('') +
      quiet('close', 'Cancel') +
      '</div>'
    : '';
  return (
    '<div class="game"><div class="arena">' +
    head(formatTime(g.time), 'home', nav('options', 'Game options', 'dots')) +
    '<div class="mobile">' +
    player(g, top) +
    '</div>' +
    (animation ? battleScene() : '') +
    board(p, lib.battle, flip, g.line.at(-1), chosen, true) +
    '<div class="mobile">' +
    player(g, other(top)) +
    '</div>' +
    special +
    '<div class="desktop">' +
    switcher +
    '</div></div><div class="sidebar"><div class="desktop">' +
    player(g, top) +
    player(g, other(top)) +
    '</div><div class="notation">' +
    (state.san.length
      ? moves(state.san.slice(-(6 - (p.ply % 2))), p.ply - Math.min(6 - (p.ply % 2), state.san.length))
      : side(p.turn) + ' to move') +
    '</div>' +
    (check(p) ? '<b role="status">Check</b>' : '') +
    (g.pending ? '<p role="status">Waiting for move confirmation</p>' : '') +
    '<div class="mobile">' +
    switcher +
    '</div>' +
    toolbar(g) +
    pickSquares +
    (online(g) && chat ? '<div class="desktop">' + messages(g) + '</div>' : '') +
    '</div></div>'
  );
}
function connectionChoices() {
  if (!link || link.peer || !link.available.length) return '';
  const peers = link.available;
  const direct = peers.filter((p) => p.automatic).length;
  const rows = peers.map((p, i) => {
    const room = p.automatic ? 'Nearby' : clean(p.roomName) || 'Connection ' + (i + 1);
    const name = clean(p.name);
    const label = name || (p.automatic && direct > 1 ? 'Nearby phone ' + (i + 1) : room);
    const detail = name || label !== room ? room : 'Compare the game code before playing';
    return row('choose:' + i, label, detail, 'phone');
  });
  if (!direct || direct === rows.length) return rows.join('');
  return rows.slice(0, direct).join('') +
    '<details><summary>Other connections (' + (rows.length - direct) + ')</summary>' +
    rows.slice(direct).join('') + '</details>';
}
function nearScreen() {
  const status = link?.status || 'Looking for a player';
  return (
    head('Play nearby', 'home') +
    wrap(
      center(
        '<div class="radar">' +
          icon('wifi', 42) +
          '</div><h2>Looking for a player</h2><p>Ask the other player to open Play nearby on their phone.</p>',
      ) +
        '<div class="box">' +
        esc(status) +
        '</div>' +
        connectionChoices() +
        btn('near', 'Try again') +
        quiet('home', 'Cancel search') +
        '<h2>Play without a connection</h2><div>' +
        row('local', 'Pass and Play', '', 'people') +
        row('computer', 'Play the computer', '', 'cpu') +
        '</div>',
    )
  );
}
function screen() {
  if (page === 'loading') return wrap('<p>Opening games…</p>');
  if (page === 'near') return nearScreen();
  if (page === 'newcup')
    return (
      head('Flight Cup') +
      wrap(
        center(portrait('K', 96)) +
          '<h2>Who’s playing?</h2>' +
          primary('localCup', 'Pass and Play') +
          btn('nearCup', 'Play nearby'),
      )
    );
  if (page === 'incoming' && incoming)
    return (
      head('Challenge', 'decline') +
      wrap(
        '<h1>' +
          esc(link?.name) +
          ' wants to play</h1>' +
          summary(incoming) +
          (incoming.prefix.length ? board(replay(incoming.prefix).p, lib.battle, !!offerSide) : '') +
          '<p>Compare the code on both screens · ' +
          esc(link?.code) +
          '</p>' +
          segment('board', ['Classic', 'Battle'], +lib.battle) +
          primary('accept', waiting ? 'Waiting…' : 'Accept challenge') +
          btn('decline', 'Decline'),
      )
    );
  if (waiting || page === 'await')
    return (
      head('Challenge', 'decline') +
      wrap(
        '<h2>Waiting for your opponent</h2><p>' +
          esc(link?.code) +
          '</p>' +
          btn('decline', 'Cancel challenge'),
      )
    );
  if (page === 'setup' && config) return setupForm(config, lib, link?.code || '');
  if (page === 'review') return reviewScreen();
  if (page === 'series' && game) return series(game, lib);
  if (page === 'game' && game) return contents(game);
  if (page === 'replay' && game) return replayScreen(game);
  return home(lib, page);
}
function render() {
  document.documentElement.classList.toggle('models', !!lib.models);
  const scroll = app.scrollTop;
  const previousResult = app.querySelector('.result h1');
  const wasOnOutcome = previousResult && previousResult === document.activeElement;
  const focused = document.activeElement as HTMLInputElement | null;
  const action = focused?.dataset.act,
    input = focused?.name,
    cursor = focused?.selectionStart;
  const markup =
    (notice
      ? '<div role="status" class="notice">' + esc(notice) + nav('dismiss', 'Dismiss', 'cross') + '</div>'
      : '') +
    screen() +
    (saveNotice && (!saveNotice.startsWith('Session only') || page !== 'game')
      ? '<div class="notice">' +
        esc(saveNotice) +
        (saveNotice.startsWith('Save failed') ? quiet('retry', 'Retry save') : '') +
        '</div>'
      : '');
  mountView(app, markup);
  if (lib.models && !tabletop(app)) {
    lib.models = false;
    lib.battle = false;
    endScene();
    notice = '3D unavailable. Switched to Classic.';
    render();
    return;
  }
  const outcome = app.querySelector<HTMLElement>('.result h1');
  app.scrollTop = outcome && !previousResult ? 0 : scroll;
  if (outcome && (!previousResult || wasOnOutcome || action === 'skip')) {
    outcome.focus({ preventScroll: true });
  } else if (action || input) {
    const restored = app.querySelector<HTMLInputElement>(
      action ? '[data-act="' + CSS.escape(action) + '"]' : '[name="' + CSS.escape(input!) + '"]',
    );
    restored?.focus({ preventScroll: true });
    if (input && cursor != null && restored?.type === 'text') restored.setSelectionRange(cursor, cursor);
  }
  cancelAnimationFrame(painting);
  const canvas = app.querySelector('.scene canvas') as HTMLCanvasElement | null,
    scene = animation;
  if (canvas && scene) {
    const draw = (now: number) => {
      if (animation !== scene) return;
      scene.at ??= now;
      const t = (now - scene.at) / scene.length;
      if (t >= 1 || !stage(canvas, t, scene.from, scene.to)) {
        endScene();
        render();
        return;
      }
      painting = requestAnimationFrame(draw);
    };
    painting = requestAnimationFrame(draw);
  }
}
let cupIntent = false,
  retrySetup: Setup | undefined;
function configure(mode: Game['mode'], cup = false) {
  closeLink();
  game = undefined;
  config = setup(mode, lib);
  config.cup = cup;
  go('setup');
}
function openGame(id: string) {
  const g = lib.games.find((x) => x.id === id);
  if (!g) return;
  show(g);
  if (online(g) && !g.result) beginSearch(g);
}
function rematch(g: Game, branch = false) {
  const s = setup(g.mode, lib);
  s.names = [g.names[g.me], g.names[other(g.me)]];
  s.level = g.level;
  s.rotate = g.rotate;
  s.clock = g.time.label;
  s.w = g.time.ms[0] / 60000 || 5;
  s.b = g.time.ms[1] / 60000 || 5;
  s.inc = g.time.inc[0] / 1000;
  s.incB = g.time.inc[1] / 1000;
  s.me = branch ? g.me : other(g.me);
  if (branch) {
    s.original = g.me;
    s.parent = g.id;
    s.prefix = [...g.prefix, ...g.line.slice(0, ply)];
  } else if (g.cup) {
    s.fixed = nextGame(g);
    if (!online(g)) {
      const next = create(s.fixed, g.mode, s.me, g.level, g.rotate, g.peer);
      next.provisional = g.provisional;
      insert(next);
      return;
    }
  }
  if (online(g) && (!link?.connected || link.remote !== g.peer)) {
    retrySetup = s;
    beginSearch(g);
    go('near');
    return;
  }
  config = s;
  go('setup');
}
async function handle(action: string) {
  const [id, arg = ''] = action.split(':'),
    g = game;
  if (id === 'start' || id === 'send') {
    const f = document.querySelector<HTMLFormElement>(id === 'start' ? '#settings' : '#chat');
    if (f?.reportValidity()) submit(f);
    return;
  }
  notice = '';
  if (id === 'dismiss') {
    render();
    return;
  }
  if (id === 'retry') {
    save();
    return;
  }
  if (id === 'tab' || id === 'home' || id === 'back') {
    leave(id === 'tab' ? ['home', 'cup', 'history'][+arg] : 'home');
    return;
  }
  if (id === 'open') {
    openGame(arg);
    return;
  }
  if (id === 'series') {
    if (replacements.length && link?.connected) {
      const target = replacements.shift()!;
      go('await');
      if (target.me === 0) challenge(nextGame(target, true), 0);
      return;
    }
    game = lib.games.find((x) => x.id === arg);
    if (game) go('series');
    return;
  }
  if (id === 'newcup') {
    go('newcup');
    return;
  }
  if (id === 'local' || id === 'computer' || id === 'localCup') {
    configure(id === 'computer' ? 'computer' : 'local', id === 'localCup');
    return;
  }
  if (id === 'near' || id === 'nearCup') {
    cupIntent = id === 'nearCup';
    retrySetup = undefined;
    config = undefined;
    beginSearch();
    return;
  }
  if (id === 'choose') {
    link?.choose(+arg);
    return;
  }
  if (id === 'board') {
    lib.battle = !!+arg;
    endScene();
    save();
    render();
    return;
  }
  if (id === 'accept') {
    await accept();
    return;
  }
  if (id === 'decline') {
    const t = incoming || offer;
    if (t) await post('decline', { id: t.id });
    leave();
    return;
  }
  if (config && page === 'setup') {
    if (id === 'cup') config.cup = !!+arg;
    if (id === 'rotate') config.rotate = !+arg;
    if (id === 'level') config.level = +arg;
    if (id === 'colour') config.me = +arg as Side;
    render();
    return;
  }
  if (!g) return;
  switch (id) {
    case 'sq':
      pick(arg);
      return;
    case 'promote':
      if (promotion.includes(arg)) move(arg);
      return;
    case 'file':
      file = arg;
      break;
    case 'resetPicker':
      chosen = file = '';
      break;
    case 'skip':
      endScene();
      break;
    case 'flip':
      flip = !flip;
      break;
    case 'close':
      panel = '';
      promotion = [];
      chosen = '';
      break;
    case 'pause':
      pause(true);
      return;
    case 'resume':
      resume();
      return;
    case 'reconnect':
      if (link?.connected) await sendState(g, 'sync');
      else beginSearch(g);
      return;
    case 'ready':
      if (!localReady && synced && (await post('ready', stamp(g)))) {
        localReady = true;
        resume();
      }
      break;
    case 'continue':
      g.mode = 'local';
      g.rotate = true;
      g.provisional = !!g.cup;
      delete g.pending;
      closeLink();
      save();
      show(g, true);
      return;
    case 'claim': {
      const draw = describe(g).draw;
      if (draw) finish({ reason: draw, winner: null });
      return;
    }
    case 'resign':
    case 'moves':
    case 'options':
    case 'picker':
    case 'switch':
    case 'chat':
      panel = id;
      endScene();
      app.scrollTop = 0;
      break;
    case 'untimed':
    case 'draw':
      if (online(g)) {
        sentAsk = id === 'untimed' ? 'Untimed' : 'Draw';
        panel = '';
        if (await post('ask', { ...stamp(g), what: sentAsk })) notice = 'Offer sent.';
      } else panel = 'draw';
      break;
    case 'agree':
      if (ask && (await post('agree', { ...stamp(g), what: ask }))) {
        resolveAsk(ask);
        ask = '';
      }
      break;
    case 'refuse':
      ask = '';
      await post('refuse', stamp(g));
      break;
    case 'confirm':
      if (g.pending) {
        alertUser('Resolve the pending move first.');
        return;
      }
      if (panel === 'resign')
        finish({ winner: other(g.mode === 'local' ? activeSide(g) : g.me), reason: 'Resignation' });
      else if (panel === 'draw') finish({ winner: null, reason: 'Draw agreed' });
      return;
    case 'replay':
      ply = g.line.length;
      go('replay');
      return;
    case 'step':
      ply = Math.max(
        0,
        Math.min((page === 'review' ? review[roundIndex]! : g).line.length, ply + Number(arg)),
      );
      break;
    case 'prove':
      rematch(g, true);
      return;
    case 'next':
    case 'rematch':
      rematch(id === 'next' ? lib.games.find((x) => x.id === arg)! : g);
      return;
    case 'chatOn':
      if (await post('chatOn', { id: g.id })) chat = true;
      break;
    case 'chatOff':
      chat = false;
      draft = '';
      await post('chatOff', { id: g.id });
      break;
    case 'mute':
      g.muted = !g.muted;
      save();
      break;
    case 'react':
      await sendChat(['👏', '💀', '⚔️', 'Watch your queen.', 'Go on then.'][+arg]!, true);
      return;
    case 'clear':
      lib.cleared.push(...g.messages.map((m) => m.id));
      g.messages = [];
      save(true);
      notice = 'Chat cleared on this phone. The other player keeps their copy.';
      break;
    case 'syncCup':
      if (link?.connected && link.remote === g.peer) {
        await shareCup(g);
        return;
      }
      beginSearch(g);
      alertUser('Open this Cup on both phones to review together.');
      return;
    case 'vote': {
      const x = review[roundIndex];
      if (x && (await post('vote', { id: x.id, vote: arg }))) {
        choice = arg;
        resolveVote();
      }
      return;
    }
  }
  render();
}
app.addEventListener('submit', (e) => {
  e.preventDefault();
  submit(e.target as HTMLFormElement);
});
function submit(f: HTMLFormElement) {
  if (f.id === 'chat') {
    void sendChat(draft);
    return;
  }
  const s = config;
  if (f.id !== 'settings' || !s) return;
  readSetup(s, f);
  const t = terms(s, lib);
  if (!validTerms(t)) {
    alertUser('Check the player names and clocks. Use two different names.');
    return;
  }
  if (s.mode === 'nearby') {
    challenge(t, s.me);
    return;
  }
  if (s.mode === 'local') lib.names = [...s.names];
  insert(create(t, s.mode, s.me, s.level, s.rotate));
}
app.addEventListener('input', (e) => {
  const target = e.target as HTMLInputElement;
  if (target.name === 'message') draft = target.value;
  if (target.id === 'ply') {
    ply = +target.value;
    render();
  }
  if (config && target.form?.id === 'settings') readSetup(config, target.form);
});
app.addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.name === 'models') {
    lib.models = t.value === '3D models';
    lib.battle = true;
    save();
    render();
  }
  if (t.name === 'speed') {
    lib.speed = t.value;
    save();
    render();
  }
  if (config && t.form?.id === 'settings') {
    readSetup(config, t.form);
    if (['clock', 'count'].includes(t.name)) render();
  }
});
let down = '';
app.addEventListener('pointerdown', (e) => {
  down = (e.target as HTMLElement).closest<HTMLElement>('.cell')?.dataset.act || '';
});
app.addEventListener('pointercancel', () => {
  down = '';
});
app.addEventListener('pointerup', (e) => {
  const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.cell')?.dataset.act;
  if (down && to && down !== to && game) {
    chosen = '';
    pick(down.slice(3));
    pick(to.slice(3));
  }
  down = '';
});
app.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (el?.dataset.act)
    void handle(el.dataset.act).catch(() => alertUser('Could not complete that action. Please retry.'));
});
const timer = setInterval(() => {
  const g = game;
  if (!g || paused || !still(g) || !g.time.ms[0] || g.pending) return;
  const t = activeSide(g),
    ms = left(g, t);
  if (!ms) {
    expire(g);
    return;
  }
  for (const el of app.querySelectorAll('[data-time="' + t + '"]')) el.textContent = clockText(ms);
}, 100);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && page === 'game' && !paused) pause(true);
});
const disposables: { close(): void }[] = [];
if (runtimeHasDomain('theme') && host.theme) {
  try {
    let changed = false;
    void host.theme
      .get()
      .then((t) => {
        if (!changed) applyTheme(t);
      })
      .catch(() => {});
    disposables.push(
      host.theme.onChanged((t) => {
        changed = true;
        applyTheme(t);
      }),
    );
  } catch {
    /* Use system appearance. */
  }
}
window.addEventListener('pagehide', () => {
  generation++;
  job++;
  closeLink();
  clearInterval(timer);
  cancelAnimationFrame(painting);
  for (const s of disposables) s.close();
});
async function init() {
  if (runtimeHasDomain('identity') && host.identity) {
    try {
      const initial = generation;
      disposables.push(host.identity.onChanged((k) => void load(k || '')));
      const key = await host.identity.getPublicKey();
      if (initial === generation) await load(key || '');
      return;
    } catch {
      /* Local play stays available. */
    }
  }
  await load('');
}
void init();
