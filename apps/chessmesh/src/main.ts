import '@napplets/family-kit/family.css';
import './styles.css';
import { applyTheme } from '@napplets/family-kit/theme';
import { runtimeHasDomain } from './domain-availability.js';
import { legal, index, colour, side, name, other, check, replay, type Side } from './rules.ts';
import {
  boardStyles,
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
import { BattleView, sceneFor, type Scene } from './battle/view.ts';
import {
  head,
  wrap,
  center,
  row,
  btn,
  primary,
  quiet,
  nav,
  select,
  home,
  setup,
  setupForm,
  readSetup,
  terms,
  board,
  boardSwitcher,
  moves,
  series,
  summary,
  esc,
  type Setup,
} from './views.ts';
import { Link, injected, type Message } from './nearby.ts';
import { merge, record, type Shared } from './sync.ts';
import { resumption, unfinished } from './resume.ts';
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
  waiting = false;
// Two phones play as one game. Each side moves at once and the shared record settles the rest.
let held = false, // A player chose Pause. Only a tap on Resume clears it.
  hidden = false, // We paused a timed game because this phone looked away.
  settled = false, // Both phones agreed on the position since they last connected.
  split = false, // The records cannot both be right.
  sending = '', // '' | 'now' | 'slow' | 'failed' for our latest move or result.
  alias = '',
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
let animation: Scene | undefined;
const battle = new BattleView(
  pick,
  () => {
    endScene();
    render();
  },
  () => {
    const three = lib.style === 'three';
    lib.style = three ? 'battle' : 'classic';
    if (!three) endScene();
    notice = three ? '3D unavailable. Switched to Battle.' : 'Battle unavailable. Switched to Classic.';
    render();
  },
);
const online = (g: Game) => g.mode === 'nearby';
const opponent = (g: Game) => g.names[other(g.me)];
const still = (g: Game) => game === g && page === 'game' && !g.result;
function save(erase = false) {
  db?.save(lib, erase);
}
function alertUser(s: string) {
  notice = s;
  render();
}
function closeLink(leaving = false) {
  if (leaving) link?.leave();
  else link?.close();
  link = undefined;
  offer = incoming = undefined;
  waiting = false;
  settled = false;
  sending = '';
  chat = peerChat = false;
  draft = '';
  ask = '';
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
  // Earlier alphas parked our own move until it was acknowledged. Play it and let the phones compare.
  for (const g of lib.games) if (g.pending) play(g, g.pending.move, g.pending.left);
  alias = '';
  void host.identity
    ?.getProfile?.()
    .then((p) => {
      if (gen === generation) alias = clean(p?.displayName || p?.name);
    })
    .catch(() => {});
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
  if (game && still(game) && !paused) pause();
  // Only a live game needs a signed departure to stop the other player's clock
  // or show that moves are offline. Setup and result screens close locally.
  closeLink(!!game && online(game) && still(game));
  config = undefined;
  game = undefined;
  go(to);
}
function activeSide(g: Game): Side {
  return ((g.prefix.length + g.line.length) % 2) as Side;
}
function left(g: Game, c: Side) {
  return Math.max(
    0,
    g.times[c] -
      (still(g) && !paused && activeSide(g) === c && g.time.ms[c]
        ? Math.floor(performance.now() - started)
        : 0),
  );
}
function freeze(g: Game) {
  if (!paused) g.times[activeSide(g)] = left(g, activeSide(g));
  paused = true;
}
function pause() {
  const g = game;
  if (!g || g.result) return;
  freeze(g);
  job++;
  animation = undefined;
  panel = chosen = '';
  promotion = [];
  save();
  render();
}
function resume() {
  const g = game;
  if (!g || g.result || !paused) return;
  // An untimed game never stops. A timed one runs only while both phones agree on it.
  if (split) return;
  if (online(g) && g.time.ms[0] && (held || !settled || !link?.connected)) return;
  paused = false;
  started = performance.now();
  notice = panel = '';
  render();
  think();
}
function hold(value: boolean) {
  const g = game;
  if (!g || !online(g) || !link?.connected || g.result) return;
  held = value;
  if (held) {
    pause();
    void share(g);
  } else {
    settled = false; // Restart the clocks when the other phone answers.
    void share(g);
    render();
  }
}
function show(g: Game, fresh = false) {
  game = g;
  paused = !!g.result || (!fresh && (!online(g) || !!g.time.ms[0]));
  started = performance.now();
  ply = g.line.length;
  flip = g.mode === 'local' ? g.rotate && activeSide(g) === 1 : !!g.me;
  chat = peerChat = held = hidden = split = false;
  draft = ask = sentAsk = sending = '';
  settled = fresh;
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
  if (g.result) return;
  g.result = result;
  paused = true;
  job++;
  animation = undefined;
  panel = '';
  save();
  held = false;
  if (online(g) && notify) void share(g);
  render();
}
function commit(g: Game, m: string, ms: number) {
  const p = history(g).p;
  if (!play(g, m, ms)) return false;
  // The legal position is already committed. New moves always replace old playback.
  animation = lib.style === 'classic' ? undefined : sceneFor(p, m, g, lib.speed, flip);
  chosen = panel = file = notice = ask = sentAsk = '';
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
/** Send this phone's record. The other phone adopts what it is missing and answers with its own. */
async function share(g: Game, reply = false) {
  return deliver(g, 'sync', { ...record(g), hold: held, reply });
}
// Play never waits for delivery. Only a move that stays undelivered is worth mentioning.
async function deliver(g: Game, type: string, data: unknown) {
  const l = link,
    line = stamp(g).line;
  if (!l?.connected) {
    // A final move can also happen offline. Keep a retry path on the result screen.
    if (g.result && game === g) {
      sending = 'failed';
      render();
    }
    return false;
  }
  const current = () => link === l && game === g && stamp(g).line === line;
  const retrying = sending === 'failed';
  sending = 'now';
  if (retrying) render();
  const slow = setTimeout(() => {
    if (current() && sending === 'now') {
      sending = 'slow';
      render();
    }
  }, 4000);
  let sent = await l.send(type, data);
  // A signed event without a receipt is safe to repeat. A refused one would ask the player again.
  for (let i = 0; sent === 'unsure' && i < 2 && current(); i++) sent = await l.send(type, data);
  clearTimeout(slow);
  if (current()) {
    const shown = sending !== 'now' && sending !== '';
    sending = sent === 'ok' ? '' : 'failed';
    if (shown || sending) render();
  }
  return sent === 'ok' && link === l;
}
function move(m: string) {
  const g = game!;
  if (!still(g) || paused) return;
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
  const before = stamp(g);
  if (commit(g, m, ms)) void deliver(g, 'move', { ...before, move: m, left: ms });
}
function expire(g: Game) {
  // Each phone calls time on its own player. The last move may still be on its way.
  if (!online(g) || activeSide(g) === g.me) finish(timeout(history(g).p));
}
function pick(coord: string) {
  const g = game!;
  if (!still(g) || paused || promotion.length) return;
  const p = history(g).p;
  if (g.mode !== 'local' && g.me !== p.turn) return;
  if (animation) endScene();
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
const myName = () => (lib.names[0] !== 'You' ? lib.names[0] : alias || 'Player ' + user.slice(0, 4));
function beginSearch(resume?: Game, previousAddress = resume ? link?.lastAddress : undefined) {
  closeLink();
  if (!resume) {
    game = undefined;
    go('near');
  }
  const mine = (f: () => void) => () => {
    if (link === l) f();
  };
  const l: Link = new Link(
    host,
    user,
    resume ? resume.names[resume.me] : myName(),
    { changed: mine(render), joined: mine(joined), lost: mine(lost), receive },
    resume?.peer,
    previousAddress,
  );
  link = l;
  void l.start();
  render();
}
function joined() {
  const l = link!,
    g = game;
  if (waiting && offer && g?.result && g.peer === l.remote) {
    challenge(offer, offerSide);
    return;
  }
  if (retrySetup) {
    config = retrySetup;
    retrySetup = undefined;
    if (config.fixed) challenge(config.fixed, config.me);
    else go('setup');
  } else if (g && (g.provisional || (g.cup && page === 'series'))) void shareCup(g);
  else if (g && online(g) && g.peer === l.remote) void share(g);
  else if (page === 'near') {
    config = setup('nearby', lib);
    config.cup = cupIntent;
    config.names[0] = myName();
    config.names[1] = l.name === config.names[0] ? 'Opponent' : l.name;
    const ours = unfinished(lib.games, l.remote);
    if (!l.supportsResume) config.resume = resumption(ours, undefined);
    else if (ours.length) void l.send('saved', ours);
    go('setup');
  }
  render();
}
// The link looks for the same phone by itself. A game waits on its board, not on a search screen.
function lost() {
  // A fresh greeting on the same route means the opponent reopened Nearby.
  // Keep an explicitly requested rematch until their new session is verified.
  if (link?.peer && waiting && offer && game?.result && game.peer) {
    link.expected = game.peer;
    return;
  }
  settled = held = hidden = chat = peerChat = false;
  offer = incoming = undefined;
  waiting = false;
  draft = ask = '';
  const g = game;
  if (g && online(g)) {
    link!.expected = g.peer ?? '';
    if (still(g) && g.time.ms[0]) pause();
    else if (page === 'incoming' || page === 'await') go('game');
    if (g.result && !sending) closeLink();
  } else if (page === 'review') {
    review = [];
    go('series');
  } else if (page !== 'series') {
    config = undefined;
    go('near');
  }
  render();
}
async function post(type: string, value: unknown) {
  const l = link;
  if (!l || !l.connected) return false;
  const ok = (await l.send(type, value)) === 'ok';
  if (!ok && link === l && l.connected) {
    waiting = false;
    alertUser('That didn’t reach ' + l.name + '. Try again.');
  }
  return ok && link === l;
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
const agreed = ({ names, time, prefix, cup, round }: Terms) =>
  JSON.stringify([names, time, prefix, cup?.id, round]);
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
  if (type === 'saved') {
    if (link.supportsResume && page === 'setup' && config && !game && !config.resume) {
      config.resume = resumption(unfinished(lib.games, sender), data);
      if (config.resume) render();
    }
    return;
  }
  const d = data as Record<string, unknown>;
  if (type === 'challenge') {
    const t = d.terms as Terms;
    if ((game && !game.result && page !== 'await') || !canStart(t) || (d.side !== 0 && d.side !== 1)) return;
    if (incoming || (offer && offer.id < t.id)) return;
    // Both players tapped Rematch. Neither should have to accept what they just asked for.
    const mutual = !!offer && agreed(offer) === agreed(t);
    offer = undefined;
    incoming = t;
    offerSide = other(d.side);
    waiting = false;
    go('incoming');
    if (mutual) void accept();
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
  if (type === 'sync' && game?.id !== d.id && (page === 'near' || page === 'setup')) {
    // They reopened a game this phone still has. Follow them to it.
    const saved = lib.games.find((x) => x.id === d.id && online(x) && x.peer === sender);
    if (saved) show(saved);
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
  if (type === 'sync') {
    void synchronise(g, d as Shared);
    return;
  }
  if (type === 'move') {
    if (typeof d.move !== 'string' || typeof d.left !== 'number' || g.result) return;
    if (stamp(g).line === d.line && activeSide(g) !== g.me) {
      // A move sent just before a pause still counts.
      const stopped = paused;
      if (commit(g, d.move, Math.min(d.left, g.times[activeSide(g)]))) sending = '';
      paused = stopped || paused;
    } else if (!(stamp(g).line + ' ').startsWith((d.line + ' ' + d.move + ' ').trimStart())) void share(g);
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
}
async function synchronise(g: Game, d: Shared) {
  const before = g.line.length;
  if (!g.result && g.time.ms[0]) freeze(g);
  if (!d.reply && !g.result) held = d.hold === true;
  const merged = merge(g, d, sentAsk);
  if (!merged) return;
  split = merged === 'split';
  if (g.line.length > before) {
    chosen = '';
    promotion = [];
  }
  if (g.result) {
    paused = true;
    held = false;
    panel = '';
  }
  if (g.line.length > before || g.result) sending = '';
  save();
  render();
  if (split) paused = true;
  if (!d.reply && !(await share(g, true))) return;
  if (game !== g || !link?.connected || split) return;
  settled = true;
  resume();
  render();
}
function resolveAsk(value: string) {
  if (value === 'Draw') finish({ reason: 'Draw agreed', winner: null }, false);
  else {
    game!.time = control('Untimed');
    game!.times = [0, 0];
    held = paused = false;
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
  if (!Array.isArray(d.items) || !d.items.length || d.items.length > 32 || review.length) return;
  // Results may finish the round on this board, but never interrupt a different one.
  if (still(g) && !d.items.some((x) => x?.id === g.id)) return;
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
        board(history(x, here).p, lib.style, false, x.line[here - 1]) +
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
        board(state.p, lib.style, flip, g.line[ply - 1]) +
        steps(g, ply) +
        '<div class="notation">' +
        moves(state.san, g.prefix.length) +
        '</div>' +
        transcript(g, ply) +
        (ply < g.line.length && !g.void ? primary('prove', 'Prove It from here') : '') +
        (g.cup ? btn('series:' + g.id, 'Series') : btn('rematch', 'Rematch · Swap colours')) +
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
  return (
    head('Game paused', 'home') +
    wrap(
      '<div class="spread">' +
        player(g, 0) +
        player(g, 1) +
        '</div>' +
        board(history(g).p, lib.style, flip, g.line.at(-1)) +
        '<h2>Both clocks are paused</h2>' +
        primary('resume', 'Resume game') +
        quiet('home', 'Leave game'),
    )
  );
}
// One line above the board says what the game is waiting for. Silence means play on.
function bulletin(g: Game) {
  const name = esc(opponent(g));
  const say = (text: string, actions = '') =>
    '<div class="bulletin"><p role="status">' + text + '</p>' + actions + '</div>';
  const alone = quiet('switch', 'Finish on this phone');
  if (split) return say('The two phones have different moves.', alone);
  if (!link?.connected) {
    const choices = connectionChoices();
    const waitingFor = link?.peer
      ? 'Waiting for ' + name + ' to open Chessmesh.'
      : g.time.ms[0]
        ? 'Looking for ' + name + '. The clocks are stopped.'
        : 'Looking for ' + name + '. The game continues when the phones reconnect.';
    return (
      say(link?.status ? esc(link.status) : waitingFor, (link?.failed ? btn('reconnect', 'Try again') : '') + alone) +
      choices
    );
  }
  if (ask)
    return say(
      ask === 'Draw' ? name + ' offers a draw.' : name + ' suggests playing without clocks.',
      btn('agree', 'Accept') + btn('refuse', 'Decline'),
    );
  if (sending === 'failed') return say('Your last move hasn’t reached ' + name + '.', btn('reconnect', 'Send again'));
  if (sending === 'slow') return say('Sending to ' + name + '…');
  if (held) return say('Game paused.', primary('release', 'Resume'));
  if (paused) return say('Reconnected. Starting the clocks…');
  return '';
}
function toolbar(g: Game) {
  return (
    '<div class="tools">' +
    (online(g) ? btn('chat', icon('chat') + 'Chat', 'tool') : '') +
    btn('moves', icon('list') + 'Moves', 'tool') +
    (online(g) && !g.time.ms[0] ? '' : btn('pause', icon('pause') + 'Pause', 'tool')) +
    btn('options', icon('dial') + 'Options', 'tool') +
    '</div>'
  );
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
        board(state.p, lib.style, flip, g.line.at(-1)) +
        (last ? '<p>Last move <b>' + esc(last) + '</b></p>' : '') +
      '</div>' +
      '<div class="result-actions">' +
        (online(g) && (sending === 'failed' || sending === 'slow')
          ? '<div class="bulletin"><p role="status">' +
            (sending === 'failed'
              ? 'Result not delivered.</p>' + btn('reconnect', 'Send again')
              : 'Sending result…</p>') +
            '</div>'
          : '') +
        primary('replay', 'Review game') +
        (g.cup ? btn('series:' + g.id, 'Series') : btn('rematch', 'Rematch · Swap colours')) +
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
  if (panel === 'switch')
    return (
      head('Pass and Play', 'close') +
      wrap(
        '<h2>Finish on this phone?</h2><p>Continue from the last agreed position. Any shared series results need confirmation on both phones.</p>' +
          board(p, 'classic', false, g.line.at(-1)) +
          primary('continue', 'Switch to Pass and Play') +
          btn('close', 'Keep waiting'),
      )
    );
  if (paused && !online(g)) return pausedView(g);
  if (panel === 'options')
    return (
      head('Game options', 'close') +
      wrap(
        boardSwitcher(lib.style) +
          select('speed', 'Animation speed', ['Adaptive', 'Cinematic', 'Instant'], lib.speed) +
          '<p>Captures never stop a clock. Adaptive shortens them as time runs down.</p>' +
          btn('flip', 'Flip board') +
          btn('picker', 'Choose a square') +
          (state.draw ? btn('claim', 'Claim ' + state.draw) : '') +
          (g.mode === 'computer' ? '' : btn('draw', 'Offer draw')) +
          (online(g) && g.time.ms[0] ? btn('untimed', 'Suggest playing without clocks') : '') +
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
          board(p, lib.style, flip, g.line.at(-1)) +
          player(g, other(top)) +
          (panel === 'chat' ? messages(g) : '<p>' + moves(state.san, g.prefix.length) + '</p>') +
          quiet('close', 'Back to game'),
      )
    );
  // Across the table the squares stay put. A move plays from its mover's
  // side before handing the view to the next player, even after a manual flip.
  const faceToFace = g.mode === 'local' && !g.rotate;
  const facingTop = faceToFace && (animation?.p.turn ?? p.turn) === top;
  const switcher = boardSwitcher(lib.style);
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
    '<div class="game' +
    (faceToFace ? ' face-to-face' : '') +
    (facingTop ? ' facing-top' : '') +
    '"><div class="arena">' +
    head(formatTime(g.time), 'home', nav('options', 'Game options', 'dots')) +
    (online(g) ? bulletin(g) : '') +
    '<div class="board-choice">' + switcher + '</div>' +
    '<div class="mobile">' +
    player(g, top) +
    '</div>' +
    board(p, lib.style, flip, g.line.at(-1), chosen, true) +
    '<div class="mobile">' +
    player(g, other(top)) +
    '</div>' +
    special +
    '</div><div class="sidebar"><div class="desktop">' +
    player(g, top) +
    player(g, other(top)) +
    '</div><div class="notation">' +
    (state.san.length
      ? moves(state.san.slice(-(6 - (p.ply % 2))), p.ply - Math.min(6 - (p.ply % 2), state.san.length))
      : side(p.turn) + ' to move') +
    '</div>' +
    (check(p) ? '<b role="status">Check</b>' : '') +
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
    const detail = name || label !== room ? room : 'Tap to play on this connection';
    return row('choose:' + i, label, detail, 'phone');
  });
  if (!direct || direct === rows.length) return rows.join('');
  return rows.slice(0, direct).join('') +
    '<details><summary>Other connections (' + (rows.length - direct) + ')</summary>' +
    rows.slice(direct).join('') + '</details>';
}
function nearScreen() {
  const paired = !!link?.peer;
  const step = (done: boolean, title: string, detail: string) =>
    '<div class="step' + (done ? ' done' : '') + '"><span>' + (done ? '✓' : '') + '</span><p><b>' +
    title + '</b><br><small>' + detail + '</small></p></div>';
  return (
    head('Play nearby', 'home') +
    wrap(
      center(
        '<div class="radar">' +
          icon('wifi', 42) +
          '</div><h2>' +
          (paired ? 'Waiting for the other player' : 'Looking for a player') +
          '</h2>',
      ) +
        (link?.status ? '<div class="box" role="status">' + esc(link.status) + '</div>' : '') +
        connectionChoices() +
        (link?.failed ? btn('near', 'Try again') : '') +
        step(paired, 'Connect the phones', 'Use the Nearby control in your app on both phones.') +
        step(!!link?.allowed, 'Allow signing for the session', 'You’re asked once. After that, just play.') +
        step(false, 'Open Play nearby on both phones', 'The game finds the other player by itself.') +
        quiet('home', 'Cancel') +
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
      head('Series') +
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
          (incoming.prefix.length ? board(replay(incoming.prefix).p, lib.style, !!offerSide) : '') +
          boardSwitcher(lib.style) +
          primary('accept', waiting ? 'Waiting…' : 'Accept challenge') +
          btn('decline', 'Decline'),
      )
    );
  if (waiting || page === 'await')
    return (
      head('Challenge', 'decline') +
      wrap(
        '<h2>Waiting for ' + esc(link?.name || 'your opponent') + '</h2>' +
          btn('decline', 'Cancel challenge'),
      )
    );
  if (page === 'setup' && config) return setupForm(config, lib);
  if (page === 'review') return reviewScreen();
  if (page === 'series' && game) return series(game, lib);
  if (page === 'game' && game) return contents(game);
  if (page === 'replay' && game) return replayScreen(game);
  return home(lib, page);
}
function render() {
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
  if (animation && !app.querySelector('.arena .battle-board, .result .battle-board')) endScene();
  if (!battle.mount(app, animation)) return;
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
  if (online(g) && !branch) s.fixed = nextGame(g);
  if (online(g) && (!link?.connected || link.remote !== g.peer)) {
    retrySetup = s;
    beginSearch(g);
    go('near');
    return;
  }
  // Same opponent, same clock, other colour. Nothing to set up.
  if (online(g) && s.fixed) {
    challenge(s.fixed, s.me);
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
  if (id === 'resumeGame') {
    const saved = lib.games.find((x) => x.id === arg);
    if (
      saved && link?.connected && config?.resume?.id === arg &&
      saved.peer === link.remote && online(saved) && !saved.result && !saved.void
    ) {
      show(saved);
      void share(saved);
    }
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
    lib.style = boardStyles[+arg] ?? 'classic';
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
    case 'resetCamera':
      battle.resetCamera();
      return;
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
      if (online(g)) hold(true);
      else pause();
      return;
    case 'release':
      hold(false);
      return;
    case 'resume':
      resume();
      return;
    case 'reconnect':
      if (link?.connected) void share(g);
      else beginSearch(g);
      return;
    case 'continue':
      g.mode = 'local';
      g.rotate = true;
      g.provisional = !!g.cup;
      closeLink(true);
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
      alertUser('Open this series on both phones to review together.');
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
  if (!g || paused || !still(g) || !g.time.ms[0]) return;
  const t = activeSide(g),
    ms = left(g, t);
  if (!ms) {
    expire(g);
    return;
  }
  for (const el of app.querySelectorAll('[data-time="' + t + '"]')) el.textContent = clockText(ms);
}, 100);
document.addEventListener('visibilitychange', () => {
  const g = game;
  if (!g || page !== 'game') return;
  if (document.hidden && !paused) {
    if (!online(g)) pause();
    else if (g.time.ms[0]) {
      hidden = true;
      hold(true);
    }
  } else if (!document.hidden && hidden) {
    hidden = false;
    hold(false);
  }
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
  battle.destroy();
  generation++;
  job++;
  closeLink();
  clearInterval(timer);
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
