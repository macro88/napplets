import { parseSharedMoment, resolveMoment } from "./shared-moment.ts";
import { loadTranscripts, localTranscript, storeTranscript } from "./transcripts.ts";
import {
  outbox,
  link,
  keys,
  themeGet,
  themeOnChanged,
  type Subscription,
  type NostrEvent,
  type RelayEventResult,
} from "@napplet/sdk";
import { Discovery, enrichShow, prepareShow } from "./discovery.ts";
import { fetchFeed } from "./shelves.ts";
import { runtimeHasDomain } from "./domain-availability.ts";
import {
  formatTime,
  publicFeedUrl,
  nostrEpisodes,
  parseFeed,
  parsePassages,
  shareRef,
  publicReferenceTags,
  type Episode,
} from "./catalog.ts";
import { LibraryStore, isStarted, lineUp, move, retainImport } from "./library.ts";
import { Player, type PlayMode, type PlayReviewOutcome } from "./player.ts";
import {
  button as btn,
  empty,
  escape as esc,
  mini,
  mountView,
  row,
} from "./presentation.ts";
import { readText, Covers } from "./material.ts";
import {
  nav,
  updatePlayback,
  content,
  marks,
  queueView,
  type ScreenState,
  type Show,
  type View,
  type Route,
  type ShareDraft,
} from "./views.ts";
import "@napplets/family-kit/family.css";
import { applyTheme } from "@napplets/family-kit/theme";
import "./styles.css";
import "./queue.css";
import "./discovery.css";

const root = document.getElementById("app")!,
  notice = document.getElementById("notice")!;
const lib = new LibraryStore(),
  covers = new Covers(root);
const subs: Subscription[] = [];
let route: Route = { view: "home" },
  history: Route[] = [],
  recent: Episode[] = [],
  catalog = new Map<string, Episode>();
const discovery = new Discovery(lib, catalog, render);
let miniObserver: IntersectionObserver | undefined;
let catalogStatus = "Looking for recent episodes…",
  feedUrl = "",
  feedError = "",
  feedLoading = false;
let draft: ShareDraft | undefined;
let initialized = false,
  disposed = false,
  locked = false,
  initFailure = "",
  lastSignature = "",
  messageTimer = 0;
let noticeKind: "bookmark" | undefined;
let playbackFocusRevision = 0;
// Keep the live region mounted across renders. Its visible copy takes up
// space above the mini-player so messages never cover playback controls.
function visibleNotice() {
  return (route.view === "share" && noticeKind === "bookmark") ||
    (route.view === "player" && player.status === "Not started" && notice.textContent?.startsWith("Playback didn’t start"))
    ? ""
    : (notice.textContent ?? "");
}
function setNotice(text: string, kind?: "bookmark") {
  noticeKind = kind;
  notice.textContent = text;
  const line = root.querySelector(".statusLine");
  if (line) line.textContent = visibleNotice();
}
function say(text: string, kind?: "bookmark") {
  setNotice(text, kind);
  clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => setNotice(""), 5500);
}
const player = new Player(lib, playerUpdate, say);
function find(id?: string | null) {
  if (!id) return;
  const stored = lib.data.episodes[id];
  const ep = catalog.get(id);
  if (ep && !ep.duration && stored?.duration && ep.audio === stored.audio) ep.duration = stored.duration;
  return ep ?? stored;
}
const current = () => find(lib.data.current);
const where = () =>
  player.connected
    ? player.position
    : (lib.data.positions[lib.data.current ?? ""] ?? 0);
const momentTime = () => Math.floor(player.pendingMoment ?? where());
function resetFeed() {
  feedRequest++;
  feedLoading = false;
  feedError = "";
  feedUrl = "";
}
const back = () => {
  if (route.view === "feed") resetFeed();
  const showId = route.view === "show" ? route.id : undefined;
  route = history.pop() ?? { view: "home" };
  render();
  const source = showId && Array.from(
    root.querySelectorAll<HTMLElement>('[data-main] [data-action="open-show"]'),
  ).find((button) => button.dataset.id === showId);
  if (source) source.focus();
  else root.querySelector<HTMLElement>("[data-main] h1")?.focus({ preventScroll: true });
};
function go(view: View | Show, id?: string, tab = false, reading?: Route["reading"]) {
  if (view === "feed" || route.view === "feed") resetFeed();
  const next: Route = typeof view === "string"
    ? { view, id, reading }
    : { view: "show", id, show: view };
  if (next.show) prepareShow(next.show);
  if (tab) history = [];
  else if (route.view !== next.view || (next.view !== "player" && route.id !== next.id)) history.push(route);
  route = next;
  render();
  root
    .querySelector<HTMLElement>("[data-main] h1")
    ?.focus({ preventScroll: true });
}
function focusPlaybackControl(outcome: PlayReviewOutcome, revision: number) {
  if (document.hidden || revision !== playbackFocusRevision) return;
  if (notice.textContent?.startsWith("Playback didn’t start")) setNotice("");
  const active = document.activeElement;
  if (outcome === "playing" && active?.matches('button:not([data-action="back"], [data-action="toggle"]), input, textarea, select, a[href]')) return;
  const label = outcome === "playing" ? "Pause" : "Resume";
  for (const control of root.querySelectorAll<HTMLButtonElement>(`button[data-action="toggle"][aria-label="${label}"]:not(:disabled)`)) {
    if (!control.getClientRects().length) continue;
    control.focus();
    return;
  }
}
async function playInPlayer(ep: Episode, mode: PlayMode = "discover", position?: number) {
  const focusRevision = playbackFocusRevision;
  let playerRoute: Route | undefined;
  let result: PlayReviewOutcome | undefined;
  await player.play(ep, mode, position, outcome => {
    result = outcome;
    if (route === playerRoute) focusPlaybackControl(outcome, focusRevision);
  });
  go("player");
  playerRoute = route;
  if (result) focusPlaybackControl(result, focusRevision);
}
function playerUpdate() {
  const signature = [
    player.status,
    player.connected,
    player.connected ? "" : where(),
    player.restoringPosition,
    player.pendingMoment,
    player.actions.join(),
    player.listening?.ready,
    player.listening?.fast,
    player.listening?.rate,
    player.listening?.sleep,
    player.downloadStatus,
    player.downloading,
    lib.data.offline?.join(),
    lib.data.pendingDownloads?.join(),
    lib.data.previousCopies?.length,
    lib.data.current,
    Math.ceil(player.duration),
  ].join("/");
  if (signature !== lastSignature) {
    lastSignature = signature;
    render();
    return;
  }
  root
    .querySelectorAll<HTMLElement>("[data-position]")
    .forEach((el) => (el.textContent = formatTime(where())));
  const slider = root.querySelector<HTMLInputElement>("#scrub");
  if (slider && slider !== document.activeElement)
    slider.value = String(where());
  updatePlayback(root, viewState());
}
let showTerm = "",
  searchStatus = "",
  searchRequest = 0;
const showSearchRelay = "wss://search.nos.today";
const showMatches = new Map<string, string>();
async function searchShows() {
  const term = showTerm.trim().toLowerCase();
  const field = root.querySelector<HTMLInputElement>("#showTerm");
  if (!term) field?.focus();
  else if (field === document.activeElement)
    root.querySelector<HTMLButtonElement>('[data-action="submit-search"]')?.focus({ preventScroll: true });
  const panel = root.querySelector<HTMLElement>("[data-main]");
  if (panel) panel.scrollTop = 0;
  const ticket = ++searchRequest;
  // Keep tappable results while refreshing the same query. Edits clear them.
  searchStatus = term ? "Searching Nostr…" : "Enter a show name.";
  render();
  if (!term) return;
  const accountName = term.replace(/\s/g, "");
  const terms = new Set([term, accountName]);
  let incomplete = false;
  let pending = terms.size;
  async function lookup(query: string) {
    try {
      const filter = { kinds: [0, 10154], search: query, limit: 32 };
      const result = await outbox.query([filter], {
        relays: [showSearchRelay],
        timeoutMs: 10000,
      });
      if (ticket !== searchRequest || disposed) return;
      for (const { event } of result.events) {
        let title: unknown;
        if (event.kind === 10154)
          title = event.tags.find((t) => t[0] === "title")?.[1];
        else if (event.kind === 0) {
          try {
            const profile = JSON.parse(event.content);
            title = profile.display_name || profile.displayName || profile.name;
          } catch {
            continue;
          }
        }
        const id = "nostr:" + event.pubkey;
        if (
          !showMatches.has(id) &&
          typeof title === "string" &&
          title.toLowerCase().replace(/\s/g, "").includes(accountName)
        )
          showMatches.set(id, title.slice(0, 200));
      }
      incomplete ||= Boolean(result.error || result.incomplete);
    } catch {
      incomplete = true;
    }
    pending--;
    if (ticket !== searchRequest || disposed) return;
    if (pending && showMatches.size && route.view === "show-search")
      render();
  }
  await Promise.all(Array.from(terms, lookup));
  if (ticket !== searchRequest || disposed) return;
  searchStatus = showMatches.size
    ? (showMatches.size === 1 ? "1 show" : showMatches.size + " shows")
    : incomplete
      ? "Results may be incomplete. Try searching again."
      : "No shows found. Try a shorter name.";
  if (route.view === "show-search") render();
}
function viewState(): ScreenState {
  return {
    route,
    recent,
    starters: discovery.starters,
    followedNew: discovery.followedNew.filter(ep => !isStarted(lib.data, ep.id)),
    shared: discovery.shared,
    profiles: discovery.profiles,
    homeTab: discovery.homeTab,
    showAll: discovery.showAll,
    catalogStatus,
    showTerm,
    showMatches,
    searchStatus,
    current,
    find,
    where,
    lib,
    player,
    feedUrl,
    feedError,
    feedLoading,
    readingStatus: route.reading?.status ?? "",
    passages: route.reading?.passages ?? [],
    search: route.reading?.search ?? "",
    draft,
    initialized,
  };
}
function render() {
  if (disposed) return;
  miniObserver?.disconnect();
  if (route.view === "home" && initialized) discovery.shown();
  if (route.view === "player" && route.id !== current()?.id) {
    const ep = current();
    route.id = ep?.id;
    route.chapters = undefined;
    route.reading = undefined;
    route.playerTab = "details";
    if (ep?.chapters || ep?.embeddedChapters?.length) void readExtra(ep, "chapters", true);
  }
  const state = viewState();
  const before = root.querySelector<HTMLElement>("[data-main]");
  const scroll = before?.scrollTop ?? 0;
  const panelScroll = before?.parentElement?.scrollTop ?? 0;
  const routeKey = route.view + "-" + (route.id ?? "");
  const same = before?.dataset.route === routeKey;
  // A player update can repaint the form. Keep pasted material in its
  // control only while the listener stays on that same screen.
  const fields = same ? before?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "textarea, #importURL",
  ) : undefined;
  const active = document.activeElement as HTMLInputElement | null;
  const restore =
    same && active && root.contains(active)
      ? {
          id: active.id,
          heading: active === before?.querySelector("h1"),
          action: active.dataset.action,
          key: active.dataset.id,
          start:
            active.type === "search" || active.type === "text" || active.type === "textarea"
              ? active.selectionStart
              : null,
        }
      : null;
  if (!initialized) {
    mountView(
      root,
      empty(initFailure || "Opening your library…") +
        (initFailure ? btn("retry-init", "Try again") : ""),
    );
    return;
  }
  const tiny = current() ?? discovery.starters[0] ?? recent[0];
  mountView(
    root,
    `<div class="tiny">${tiny ? `<div class="sub">${current() ? "Continue listening" : esc(tiny.show)}</div><h2>${esc(tiny.title)}</h2>${btn(current() ? "toggle" : "play", player.status === "Playing" ? "Pause" : current() ? "Resume" : "Play", { id: tiny.id, icon: player.status === "Playing" ? "pause" : "play", text: player.status === "Playing" ? "Pause" : current() ? "Resume" : "Play", style: "primary" })}` : route.view === "feed" ? "" : btn("feed", "Add RSS feed")}</div>
  <div class="layout ${["feed", "show", "episode"].includes(route.view) ? "feedOpen" : ""}"><aside class="browse"><h2>Recent on Nostr</h2>${btn("feed", "Add RSS feed", { icon: "add", text: "Add RSS feed" })}${recent.map((e) => row(e, undefined, undefined, lib.data.finished.includes(e.id))).join("")}${catalogStatus ? empty(catalogStatus) + btn("refresh", "Refresh episodes") : ""}</aside>
  <section class="center">
    <div data-main data-route="${esc(routeKey)}">${content(state)}</div>
    <div class="message statusLine" aria-hidden="true">${esc(visibleNotice())}</div>
    ${current() && route.view !== "player" ? mini(current()!, player.status, where()) : ""}
    ${nav(state)}
  </section>
  <aside class="asideQueue">${route.view === "queue" ? "" : queueView(state, true)}${route.view === "bookmarks" ? "" : marks(state, true)}</aside></div>`,
  );
  const main = root.querySelector<HTMLElement>("[data-main]")!;
  fields?.forEach((field) => {
    const target = document.getElementById(field.id);
    if (target !== field && (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement))
      target.value = field.value;
  });
  if (same) {
    main.scrollTop = scroll;
    main.parentElement!.scrollTop = panelScroll;
  }
  const h = main.querySelector("h1");
  if (h) h.tabIndex = -1;
  if (restore && !active?.isConnected) {
    const target = restore.heading
      ? h
      : restore.id
        ? document.getElementById(restore.id)
        : Array.from(main.querySelectorAll<HTMLElement>("[data-action]")).find(
            (n) =>
              n.dataset.action === restore.action && n.dataset.id === restore.key,
          );
    target?.focus({ preventScroll: true });
    if ((target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && restore.start !== null)
      target.setSelectionRange(restore.start, restore.start);
  }
  const top = main.querySelector<HTMLElement>("section.top");
  const bar = root.querySelector<HTMLElement>(".mini");
  if (top && bar && top.dataset.id === lib.data.current) {
    bar.hidden = top.getBoundingClientRect().bottom > main.getBoundingClientRect().top;
    miniObserver = new IntersectionObserver(([entry]) => {
      if (entry && bar.isConnected) bar.hidden = entry.isIntersecting;
    }, { root: main });
    miniObserver.observe(top);
  }
  covers.refresh();
}
let refreshing = false,
  feedRequest = 0;
async function refresh() {
  if (refreshing) return;
  if (!runtimeHasDomain("outbox")) {
    catalogStatus =
      "Nostr discovery is unavailable. You can still open a public feed.";
    render();
    return;
  }
  refreshing = true;
  catalogStatus = "Looking for recent episodes…";
  render();
  try {
    const result = await outbox.query([{ kinds: [54], limit: 45 }], {
      timeoutMs: 6500,
    });
    const events = result.events
      .filter(({ event }) => event.kind === 54)
      .slice(0, 45);
    const authors = [...new Set(events.map(({ event }) => event.pubkey))];
    let shows: NostrEvent[] = [];
    if (authors.length) {
      try {
        const r = await outbox.query(
          [{ kinds: [10154], authors, limit: authors.length }],
          { timeoutMs: 4500 },
        );
        shows = r.events.map((x) => x.event);
      } catch {
        /* Episode titles remain available. */
      }
    }
    if (disposed) return;
    recent = nostrEpisodes(events, shows);
    for (const ep of recent) {
      ep.relayHint ??= find(ep.id)?.relayHint;
      catalog.set(ep.id, ep);
    }
    catalogStatus =
      result.incomplete || result.error
        ? "Relay results are incomplete. Refresh to try again."
        : recent.length
          ? ""
          : "No recent episodes found. Add an RSS feed or refresh.";
  } catch {
    catalogStatus =
      "Could not reach the episode catalog. Your library is still available.";
  } finally {
    refreshing = false;
    render();
  }
}
function openNostrShow(id: string) {
  const cached = new Map<string, Episode>();
  for (const e of [...Object.values(lib.data.episodes), ...catalog.values()])
    if (e.showId === id) cached.set(e.id, e);
  const show: Show = {
    id,
    title: showMatches.get(id) || lib.data.followed[id] || cached.values().next().value?.show || "Nostr podcast",
    episodes: [...cached.values()],
    loading: runtimeHasDomain("outbox"),
  };
  if (!show.loading) show.message = "Nostr episode lookup is unavailable.";
  // Playback can prune a completed episode from storage while this row
  // is still visible. Keep the displayed episode independently addressable.
  for (const e of show.episodes) catalog.set(e.id, e);
  go(show, id);
  // Network reads must not hold the click lock while the listener navigates.
  if (show.loading) {
    void loadShowEpisodes(show, route);
    void enrichShow(show, () => {
      if (route.show === show) render();
    }).catch(() => { /* Keep the cached title if show metadata is unavailable. */ });
  }
}

async function loadShowEpisodes(show: Show, owner: Route) {
  const author = show.id.slice(6);
  const rows: RelayEventResult[] = [];
  const relevant = () =>
    !disposed && (route === owner || history.includes(owner));
  const merge = () => {
    const items = nostrEpisodes(
      rows.filter(({ event }) => event.pubkey === author),
      [],
    );
    const cached = new Map(show.episodes.map((e) => [e.id, e]));
    for (const e of items) {
      e.show = show.title;
      e.relayHint ??= cached.get(e.id)?.relayHint;
      // Relay results arrive while an existing row can be under a finger.
      // Append new IDs and keep visible labels stable for this visit.
      if (!cached.has(e.id)) cached.set(e.id, e);
      catalog.set(e.id, e);
    }
    show.episodes = [...cached.values()];
    return items.length;
  };
  let incomplete = false;
  let found = 0;
  try {
    const result = await outbox.query(
      [{ kinds: [54, 1], authors: [author], limit: 70 }],
      { authors: [author], timeoutMs: 9000 },
    );
    if (!relevant()) return;
    incomplete = Boolean(result.incomplete || result.error);
    rows.push(...result.events);
    found = merge();
  } catch {
    incomplete = true;
  }
  if (!relevant()) return;
  if (showMatches.has(show.id) && (incomplete || !found)) {
    if (found && route === owner) render();
    try {
      const filter = {
        kinds: [54, 1],
        authors: [author],
        search: show.title.toLowerCase().replace(/\s/g, ""),
        limit: 40,
      };
      const indexed = await outbox.query([filter], {
        relays: [showSearchRelay],
        timeoutMs: 10000,
      });
      if (!relevant()) return;
      incomplete ||= Boolean(indexed.incomplete || indexed.error);
      rows.push(...indexed.events);
      found = merge();
    } catch {
      incomplete = true;
    }
  }
  if (!relevant()) return;
  show.loading = false;
  if (incomplete)
    show.message = show.episodes.length
      ? "Episode results may be incomplete."
      : "Could not complete the episode lookup.";
  else if (!found)
    show.message = show.episodes.length
      ? "No playable episodes returned. Showing cached episodes."
      : "No playable episodes found.";
  if (route === owner) render();
}

function importedShow(id: string, fallback?: Episode): Show {
  const ids = lib.data.imported?.[id];
  const episodes = ids
    ? ids.map((key) => lib.data.episodes[key]!)
    : [...catalog.values()].filter((e) => e.showId === id);
  if (!episodes.length && fallback) episodes.push(fallback);
  return {
    id,
    title: lib.data.followed[id] || episodes[0]?.show || "Imported show",
    episodes,
  };
}
async function importFeed(privateMode = false) {
  const field = root.querySelector<HTMLTextAreaElement>("#feedXML")!;
  const origin = root.querySelector<HTMLInputElement>("#importURL")!;
  const raw = field.value.trim();
  const showProblem = (message: string) => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    route.importProblem = message;
    render();
    const problem = root.querySelector<HTMLElement>("#importProblem");
    if (problem) {
      problem.tabIndex = -1;
      problem.focus({ preventScroll: true });
      problem.scrollIntoView({ block: "center" });
    }
  };
  if (!raw) {
    showProblem("Paste RSS or Atom XML to import a feed.");
    return;
  }
  let parsed;
  try {
    parsed = privateMode || route.id?.startsWith("import:private:")
      ? parseFeed(raw, route.id ?? "", "private")
      : parseFeed(raw, route.id?.slice(7) ?? origin.value.trim(), true);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Check the pasted feed.";
    showProblem(message);
    return;
  }
  const owner = route;
  try {
    player.invalidateQueue();
    await lib.refreshEpisodes(parsed);
  } catch {
    if (route === owner && !disposed) showProblem("Could not save the imported episodes. Check your library space and try again.");
    return;
  }
  for (const [id, e] of catalog)
    if (e.showId === parsed.id) catalog.delete(id);
  for (const e of parsed.episodes) catalog.set(e.id, e);
  if (disposed || route !== owner) return;
  const previous = history.at(-1);
  if (route.id === parsed.id && previous?.show?.id === parsed.id) {
    previous.show = parsed;
    back();
  } else go(parsed, parsed.id);
}
async function openFeed(input: string) {
  const url = publicFeedUrl(input);
  if (!url) {
    feedError = "Use a public HTTPS address without keys, queries or fragments. For a membership feed, paste the XML below and choose Import privately.";
    render();
    return;
  }
  const request = ++feedRequest;
  const owner = route;
  feedUrl = input;
  feedLoading = true;
  feedError = "";
  render();
  const stillOpen = () =>
    !disposed && request === feedRequest && route === owner;
  let failure =
    "Could not read this public feed. Check the URL and try again. Some shells restrict RSS files.";
  try {
    const parsed = await fetchFeed(url);
    if (!stillOpen()) return;
    failure =
      "Could not save the updated episodes to your library. Try opening the feed again.";
    player.invalidateQueue();
    await lib.refreshEpisodes(parsed);
    if (!stillOpen()) return;
    for (const e of parsed.episodes) catalog.set(e.id, e);
    go(parsed);
  } catch {
    if (stillOpen()) feedError = failure;
  } finally {
    if (request === feedRequest) feedLoading = false;
    if (stillOpen()) render();
  }
}
async function readExtra(e: Episode, kind: "transcript" | "chapters", inline = false) {
  const reading: NonNullable<Route["reading"]> = {passages: [], status: "", search: ""};
  const text = kind === "transcript" && localTranscript(e.id);
  const owner = route;
  if (inline && kind === "chapters" && owner.chapters) reading.passages = owner.chapters;
  else if (text) reading.passages = parsePassages(text, "transcript");
  else if (kind === "chapters" && e.embeddedChapters?.length)
    reading.passages = e.embeddedChapters;
  else reading.status = "Opening publisher text…";
  if (inline) {
    owner.playerTab = kind;
    owner.reading = reading;
    if (kind === "chapters" && !reading.status) owner.chapters = reading.passages;
  } else go(kind, e.id, false, reading);
  if (!reading.status) return;
  try {
    const url = e[kind];
    if (!url) throw Error("The publisher has not supplied this material.");
    reading.passages = parsePassages(await readText(url), kind);
    reading.status = reading.passages.length ? "" : "The publisher supplied no entries.";
  } catch {
    reading.status = "Could not open the publisher’s text. Return to the episode to try again.";
  } finally {
    const chapters = inline && kind === "chapters" && owner.id === e.id;
    if (chapters && reading.passages.length) owner.chapters = reading.passages;
    if (!disposed && (route.reading === reading || (chapters && owner === route))) render();
  }
}
async function saveQueue() {
  const entries = lib.data.queue.filter(key => !lib.data.offline?.includes(key))
    .map(key => lib.data.episodes[key]).filter((item): item is Episode => !!item);
  if (entries.length && lib.data.wifi) await player.download(entries, "wifi");
}
async function handle(action: string, id: string) {
  const ep = find(id);
  switch (action) {
    case "home-tab":
      await discovery.select(id);
      return;
    case "see-all":
      discovery.showAll = true;
      break;
    case "show-tab":
      if (id === "episodes" || id === "about" || id === "shared") route.showTab = id;
      break;
    case "more-show":
      route.more = !route.more;
      break;
    case "play-newest": {
      const newest = route.show?.episodes.slice().sort((a,b) => b.published - a.published)[0];
      if (newest) await playInPlayer(newest);
      return;
    }
    case "website": {
      const site = route.show?.website;
      if (!site) return;
      if (!runtimeHasDomain("link")) say("This shell cannot open websites.");
      else if ((await link.open(site, {label: route.show?.title})).status !== "opened")
        say("Website was not opened.");
      return;
    }
    case "share-show":
      if (!route.show?.shareText) return;
      if (!runtimeHasDomain("outbox")) {
        say("This shell has not granted public posting.");
        return;
      }
      draft = { shareShow: true, time: 0, content: route.show.shareText, tags: [], state: "ready" };
      go("share");
      return;
    case "play-shared": {
      const post = discovery.shared.find(item => item.id === id);
      const episode = find(post?.episodeId);
      if (post && episode) await playInPlayer(episode, "shared", post.startAt ?? 0);
      return;
    }
    case "player-tab": {
      const playing = current();
      if (!playing || route.view !== "player") return;
      if (id === "details") {
        route.playerTab = id;
        route.reading = undefined;
      } else if (id === "chapters" || id === "transcript") void readExtra(playing, id, true);
      break;
    }
    case "forward":
      if (player.actions.includes("seek")) player.seek(where() + 30);
      return;
    case "finish-queue":
      route.editingQueue = false;
      render();
      root.querySelector<HTMLButtonElement>('[data-main] [data-action="edit-queue"]')?.focus();
      return;
    case "edit-queue":
      route.editingQueue = !route.editingQueue;
      render();
      return;
    case "submit-search":
      void searchShows();
      return;
    case "show-search":
      go("show-search");
      return;
    case "open-moment":
      go("shared-moment");
      return;
    case "find-moment": {
      const owner = route;
      if (owner.view !== "shared-moment" || owner.moment !== undefined) return;
      const field = root.querySelector<HTMLTextAreaElement>("#sharedText");
      const moment = parseSharedMoment(field?.value ?? "");
      if (!moment) {
        field?.focus();
        say("Paste the full Podcast share with its start time and nostr:note link.");
        return;
      }
      if (!runtimeHasDomain("outbox")) {
        say("Nostr episode lookup is unavailable.");
        return;
      }
      owner.moment = moment.time;
      render();
      // Release the click lock while the network is busy so Back still works.
      void resolveMoment(moment.eventId).catch(() => undefined).then((episode) => {
        if (disposed || owner !== route) return;
        if (!episode || (episode.duration && moment.time >= episode.duration)) {
          owner.moment = undefined;
          say(episode ? "The shared time is outside this episode." : "Could not find a playable episode. Try again.");
        } else {
          catalog.set(episode.id, episode);
          owner.id = episode.id;
        }
        render();
        root.querySelector<HTMLElement>(episode && owner.id ? "[data-main] h1" : "#sharedText")?.focus();
      });
      return;
    }
    case "play-moment":
      if (ep && route.view === "shared-moment" && id === route.id && route.moment !== undefined) {
        await playInPlayer(ep, "discover", route.moment);
      }
      return;
    case "retry-init":
      await init();
      return;
    case "refresh":
      await refresh();
      return;
    case "tab":
      go(id as View, undefined, true);
      return;
    case "back":
      if (route.view === "share") draft = undefined;
      back();
      return;
    case "preview-feed":
      if (!feedLoading) await openFeed(feedUrl);
      return;
    case "import-private":
    case "import-feed":
      if (!feedLoading) await importFeed(action === "import-private");
      return;
    case "refresh-import":
      go("feed", id);
      return;
    case "feed":
      go("feed");
      return;
    case "detail":
      go("episode", id);
      return;
    case "player":
      go("player");
      return;
    case "resume":
    case "play":
    case "queued":
    case "return":
      if (ep) {
        await playInPlayer(
          ep,
          action === "queued"
            ? "queue"
            : action === "return"
              ? "next"
              : "discover",
        );
      } else say("This episode is no longer available.");
      return;
    case "toggle": {
      const reviewRoute = route;
      const focusRevision = playbackFocusRevision;
      await player.toggle(outcome => {
        if (route === reviewRoute) focusPlaybackControl(outcome, focusRevision);
      });
      return;
    }
    case "rewind":
      player.seek(where() - 15);
      return;
    case "mark": {
      const e = current();
      if (!e) return;
      const time = momentTime();
      await lib.change((l) => {
        if (!l.bookmarks.some((m) => m.id === e.id && m.time === time))
          l.bookmarks.unshift({ id: e.id, time });
        l.episodes[e.id] = e;
      });
      say("Saved at " + formatTime(time), "bookmark");
      break;
    }
    case "moment": {
      const m = lib.data.bookmarks[Number(id)];
      const e = m && find(m.id);
      if (m && e) {
        await playInPlayer(e, "discover", m.time);
      }
      return;
    }
    case "unmark": {
      const index = Number(id);
      const source = document.activeElement;
      await lib.change((l) => { l.bookmarks.splice(index, 1); });
      const restore = source instanceof HTMLButtonElement &&
        source.dataset.action === "unmark" && source === document.activeElement;
      render();
      say("Bookmark removed.");
      if (restore && route.view === "bookmarks") {
        const moments = root.querySelectorAll<HTMLElement>('[data-main] [data-action="moment"]');
        (moments[index] ?? moments[index - 1] ?? root.querySelector<HTMLElement>("[data-main] h1"))?.focus();
      }
      return;
    }
    case "next":
    case "last":
      if (ep) {
        player.invalidateQueue();
        await lib.change((l) => lineUp(l, ep, action === "next"));
        if (lib.data.wifi && player.preview && !player.connected) await saveQueue();
        say("Queue updated.");
      }
      break;
    case "up":
    case "down":
    case "unqueue": {
      player.invalidateQueue();
      const removing = action === "unqueue";
      const index = lib.data.queue.indexOf(id);
      if (index < 0) return;
      await lib.change((l) => {
        if (removing) l.queue = l.queue.filter((k) => k !== id);
        else move(l.queue, id, action === "up" ? -1 : 1);
      });
      const queue = lib.data.queue;
      const focused = document.activeElement;
      const restore =
        focused instanceof HTMLButtonElement &&
        focused.dataset.action === action &&
        focused.dataset.id === id;
      render();
      say(
        removing
          ? `Removed ${ep?.title ?? "episode"} from the queue.`
          : `Moved to position ${queue.indexOf(id) + 1} of ${queue.length}.`,
      );
      if (restore && route.view === "queue") {
        // Keep focus on the moved episode. After removal, focus the next
        // title (or previous at the end), never another destructive action.
        const key = removing ? (queue[index] ?? queue[index - 1]) : id;
        const buttons = Array.from(
          root.querySelectorAll<HTMLButtonElement>("[data-main] button:enabled"),
        ).filter((button) => button.dataset.id === key);
        const control = (name: string) =>
          buttons.find((button) => button.dataset.action === name);
        const target = removing
          ? control("detail")
          : (control(action) ?? control(action === "up" ? "down" : "up"));
        const next = target ?? root.querySelector<HTMLElement>("[data-main] h1");
        next?.focus({ preventScroll: true });
        next?.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    case "keep-following":
      route.confirmUnfollow = false;
      break;
    case "follow":
    case "confirm-unfollow":
    case "follow-show": {
      const showId = action === "follow" ? ep?.showId : route.show?.id,
        title = action === "follow" ? ep?.show : route.show?.title;
      if (!showId || !title) return;
      if (action === "follow-show" && lib.data.followed[showId]) {
        route.confirmUnfollow = true;
        break;
      }
      if (action === "confirm-unfollow" && (!route.confirmUnfollow || !lib.data.followed[showId])) return;
      route.confirmUnfollow = false;
      await lib.change((l) => {
        if (l.followed[showId]) {
          delete l.followed[showId];
          if (l.imported) delete l.imported[showId];
        } else if (showId.startsWith("import:")) {
          retainImport(l, importedShow(showId, ep));
        } else l.followed[showId] = title;
      });
      discovery.refreshFollowing();
      say(
        lib.data.followed[showId]
          ? "Show followed privately."
          : "Show removed from followed shows.",
      );
      break;
    }
    case "open-show": {
      if (id.startsWith("import:")) {
        const show = importedShow(id);
        for (const e of show.episodes) catalog.set(e.id, e);
        go(show, id);
        return;
      }
      if (id.startsWith("rss:")) {
        go("feed");
        await openFeed(id.slice(4));
        return;
      }
      openNostrShow(id);
      return;
    }
    case "bookmarks":
    case "controls":
      go(action);
      return;
    case "downloads":
      go(action);
      await player.recoverDownload();
      return;
    case "rate":
      await player.setSpeed(Number(id));
      return;
    case "timer":
      player.timer(id);
      return;
    case "cancel-download":
      await player.cancelPending();
      render();
      return;
    case "forget-pending":
      await lib.change(l => { l.pendingDownloads = l.pendingDownloads?.filter(key => key !== id); });
      render();
      return;
    case "remove-previous": {
      const old = lib.data.previousCopies?.[Number(id)];
      if (old && player.preview) await player.download([old], "remove");
      return;
    }
    case "save-queue":
      await saveQueue();
      return;
    case "download-info":
    case "remove-download":
      go("downloads");
      if (ep && player.preview) await player.download([ep], action === "remove-download" ? "remove" : "save");
      return;
    case "chapters":
    case "transcript":
      if (ep) await readExtra(ep, action);
      return;
    case "saved-texts":
      go("saved-texts");
      return;
    case "add-text":
      go("add-text", id);
      return;
    case "save-text":
    case "remove-text": {
      if ((!ep && !localTranscript(id)) || route.view !== "add-text" || route.id !== id) return;
      const field = root.querySelector<HTMLTextAreaElement>("#localText");
      if (!field) return;
      const owner = route;
      await storeTranscript(id, action === "remove-text" ? undefined : field.value, ep?.title);
      if (disposed || route !== owner) return;
      history = history.filter(r => r.view !== "transcript" || r.id !== id);
      if (!ep || action === "remove-text") back();
      else {
        route = history.pop() ?? { view: "home" };
        await readExtra(ep, "transcript");
      }
      return;
    }
    case "cue": {
      const e = find(route.id),
        p = route.reading?.passages[Number(id)];
      if (e && p?.time !== undefined) {
        if (route.view === "player") {
          if (player.actions.includes("seek")) player.seek(p.time);
        } else await playInPlayer(e, "discover", p.time);
      }
      return;
    }
    case "share-bookmark":
    case "share": {
      const bookmark = action === "share-bookmark" ? lib.data.bookmarks[Number(id)] : undefined;
      const e = action === "share" ? current() : find(bookmark?.id);
      if (!e) return;
      const ref = shareRef(e);
      if (!ref) {
        say("This episode has no safe public link. You can still bookmark it.");
        return;
      }
      if (!runtimeHasDomain("outbox")) {
        say("This shell has not granted public posting.");
        return;
      }
      const time = bookmark?.time ?? momentTime();
      draft = {
        ep: e,
        time,
        content: e.title.replace(/[\r\n\u2028\u2029]+/g, " ") + "\nStart at " + formatTime(time) + " (seek manually if needed)\n" + ref,
        tags: publicReferenceTags(e),
        state: "ready",
      };
      if (noticeKind === "bookmark") setNotice("");
      go("share");
      return;
    }
    case "cancel-share":
      draft = undefined;
      back();
      return;
    case "post": {
      if (!draft || draft.state !== "ready") return;
      const item = draft;
      item.state = "sending";
      render();
      try {
        const result = await outbox.publish({
          kind: 1,
          content: item.content,
          tags: item.tags,
          created_at: Math.floor(Date.now() / 1000),
        });
        if (disposed) return;
        if (
          !result.ok ||
          !result.event ||
          result.event.kind !== 1 ||
          result.event.content !== item.content ||
          (result.relays && !Object.values(result.relays).some(Boolean))
        ) {
          if (/declin|denied|cancel|refus/i.test(result.error ?? "")) {
            item.state = "ready";
            say("Post declined. Your bookmark and playback are unchanged.");
          } else {
            item.state = "uncertain";
            say("Delivery is unconfirmed.");
          }
        } else {
          say(item.shareShow ? "Show shared on Nostr." : "Moment shared on Nostr.");
          if (draft === item) {
            draft = undefined;
            back();
          }
        }
      } catch {
        item.state = "uncertain";
        say("Delivery is unconfirmed.");
      }
      break;
    }
  }
  render();
}
root.addEventListener("click", (event) => {
  const target = (event.target as Element).closest<HTMLButtonElement>(
    "button[data-action]",
  );
  if (!target || target.disabled || locked) return;
  // Keep command order predictable even on double taps.
  locked = true;
  void handle(target.dataset.action!, target.dataset.id ?? "")
    .catch((e) =>
      say(
        e instanceof Error
          ? e.message
          : "The shell could not complete that action.",
      ),
    )
    .finally(() => {
      locked = false;
    });
});
let compositionEnd = -Infinity;
root.addEventListener("compositionend", e => { compositionEnd = e.timeStamp; });
root.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 ||
      Math.abs(e.timeStamp - compositionEnd) < 50) return;
  const id = (e.target as Element).id;
  if (id === "feedURL") {
    e.preventDefault();
    if (!feedLoading) void openFeed(feedUrl).catch((e) => say(e.message));
  } else if (id === "showTerm") {
    e.preventDefault();
    void searchShows();
  }
});
root.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === "feedXML" || el.id === "importURL") {
    route.importProblem = undefined;
    document.getElementById("importProblem")?.remove();
  }
  if (el.id === "showTerm" && el.value !== showTerm) {
    showTerm = el.value;
    searchRequest++;
    showMatches.clear();
    searchStatus = "";
    render();
  }
  if (el.id === "feedURL") feedUrl = el.value;
  if (el.id === "findText") {
    if (route.reading) route.reading.search = el.value;
    render();
  }
});
root.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === "scrub") player.seek(Number(el.value));
  if (el.id === "wifi") {
    const enabled = el.checked;
    const cancel = enabled ? Promise.resolve() : player.cancelWifi();
    void cancel
      .then(() => lib.change((l) => {
        l.wifi = enabled;
        if (!enabled) l.pendingDownloads = l.pendingDownloads?.filter(id => !l.pendingWifi?.includes(id));
      }))
      .then(async () => {
        say("Download preference saved.");
        if (enabled && player.preview && !player.connected) await saveQueue();
      })
      .catch((e) => say(e.message))
      .finally(render);
  }
});
async function init() {
  try {
    await lib.load();
    await player.recover().catch(() => say("Could not restore background progress. Your last saved position is still available."));
    await loadTranscripts().catch(() => say("Saved transcripts could not be opened."));
    discovery.start(subs);
    initialized = true;
    render();
    void player.recoverDownload().catch(() => say("Could not check download progress."));
    void refresh();
  } catch {
    initFailure =
      "Podcast could not open the saved library. Allow storage in the shell, then try again.";
    render();
  }
}
if (runtimeHasDomain("theme")) {
  const receiveTheme = (theme: Parameters<typeof applyTheme>[0]) => {
    if (!disposed) applyTheme(theme);
  };
  let changed = false;
  void themeGet()
    .then(theme => { if (!changed) receiveTheme(theme); })
    .catch(() => {});
  try {
    subs.push(themeOnChanged(theme => {
      changed = true;
      receiveTheme(theme);
    }));
  } catch {
    /* local theme fallback */
  }
}
const shortcuts = ["toggle", "rewind", "mark"] as const;
const registered: string[] = [];
if (runtimeHasDomain("keys"))
  for (const [i, act] of shortcuts.entries()) {
    const name = "podcast." + act;
    void keys
      .registerAction({
        id: name,
        label: ["Play or pause", "Back 15 seconds", "Bookmark moment"][i]!,
      })
      .then(() => {
        if (disposed) {
          keys.unregisterAction(name);
          return;
        }
        registered.push(name);
        subs.push(
          keys.onAction(name, () => {
            void handle(act, "").catch((e) => say(e.message));
          }),
        );
      })
      .catch(() => {});
  }
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    playbackFocusRevision++;
    player.checkpoint();
  } else if (initialized) void player.recoverDownload().catch(() => say("Could not check download progress."));
});
window.addEventListener(
  "pagehide",
  (e) => {
    if (route.view === "feed") resetFeed();
    root
      .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea, #importURL, #feedURL")
      .forEach((field) => {
        field.value = "";
      });
    player.checkpoint();
    if (e.persisted) return;
    disposed = true;
    miniObserver?.disconnect();
    discovery.close();
    player.close();
    covers.close();
    for (const s of subs) s.close();
    for (const id of registered) keys.unregisterAction(id);
  },
  { once: false },
);
void init();
