import { sharedMomentForm } from "./shared-moment.ts";
import { localTranscript, transcriptForm, savedTexts } from "./transcripts.ts";
import type { LibraryStore } from "./library.ts";
import type { Player } from "./player.ts";
import {
  durationLabel,
  formatTime,
  shareRef,
  type Episode,
  type Feed,
  type Passage,
} from "./catalog.ts";
import {
  button as btn,
  cover,
  empty,
  escape as esc,
  heading,
  icon,
  row,
} from "./presentation.ts";
export type View =
  | "show-search"
  | "shared-moment"
  | "home"
  | "queue"
  | "library"
  | "player"
  | "episode"
  | "feed"
  | "show"
  | "chapters"
  | "saved-texts"
  | "add-text"
  | "transcript"
  | "bookmarks"
  | "downloads"
  | "share"
  | "controls";
export type Route = { view: View; editingQueue?: boolean; id?: string; show?: Show; moment?: number; importProblem?: string; reading?: { passages: Passage[]; status: string; search: string } };
export type ShareDraft = {
  ep: Episode;
  time: number;
  content: string;
  tags: string[][];
  state: "ready" | "sending" | "uncertain";
};
export type Show = Feed & {
  loading?: boolean;
  message?: string;
};
export interface ScreenState {
  route: Route;
  recent: Episode[];
  catalogStatus: string;
  current: () => Episode | undefined;
  find: (id?: string | null) => Episode | undefined;
  where: () => number;
  lib: LibraryStore;
  player: Player;
  feedUrl: string;
  feedError: string;
  feedLoading: boolean;
  readingStatus: string;
  passages: Passage[];
  showTerm: string;
  showMatches: Map<string, string>;
  searchStatus: string;
  search: string;
  draft?: ShareDraft;
  initialized: boolean;
}
const actions = (...items: string[]) =>
  '<div class="actions">' + items.join("") + "</div>";
export function nav(state: ScreenState) {
  const { route } = state;
  return (
    '<nav aria-label="Main">' +
    (["home", "queue", "library"] as const)
      .map((v) => {
        const label = v[0]!.toUpperCase() + v.slice(1);
        const active =
          v === route.view ||
          (v === "library" && ["downloads", "bookmarks"].includes(route.view));
        return `<button data-action="tab" data-id="${v}" ${active ? 'aria-current="page"' : ""}>${icon(v)}<span>${label}</span></button>`;
      })
      .join("") +
    "</nav>"
  );
}
function episodeNote(state: ScreenState, ep: Episode) {
  const { queue, bookmarks } = state.lib.data;
  const at = queue.indexOf(ep.id);
  const saved = bookmarks.some(m => m.id === ep.id);
  return [ep.show, ep.duration && durationLabel(ep.duration),
    at >= 0 && "Queued #" + (at + 1), saved && "Bookmark saved",
    state.lib.data.offline?.includes(ep.id) ? "Saved offline" :
    state.lib.data.pendingDownloads?.includes(ep.id) ? "Download pending" :
      (saved || at >= 0) && "Streaming only"].filter(Boolean).join(" · ");
}
function searchView(state: ScreenState) {
  const { showTerm, searchStatus, showMatches, recent } = state;
  const term = showTerm.trim().toLowerCase();
  const results = Array.from(showMatches, ([id, title], index) => {
    const known = recent.find(e => e.showId === id);
    const art = cover({ show: title, image: known?.image });
    const followed = state.lib.data.followed[id];
    return `<button type="button" class="showResult" data-action="open-show" data-id="${esc(id)}" aria-label="${esc(title)}" aria-describedby="result-${index}">
      ${art}<span class="resultName">${esc(title)}<span class="sub" id="result-${index}">${followed ? "Following" : "Nostr"} · View episodes</span></span>${icon("next")}
    </button>`;
  });
  const local = recent.filter(e => !term || e.title.toLowerCase().includes(term)).slice(0, 6);
  const more = !results.length && local.length && !searchStatus
    ? `<section class="searchRecent"><h2>${term ? "Matching episodes" : "Recent episodes"}</h2>` +
      local.map(e => row(e, undefined, episodeNote(state, e))).join("") + "</section>"
    : "";
  return heading("Search shows", "", true) +
    `<search class="showLookup">
      <label class="sr" for="showTerm">Show name</label>
      <input type="search" id="showTerm" value="${esc(showTerm)}" maxlength="100" placeholder="Show name" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
      ${btn("submit-search", "Search shows", { style: "primary", icon: "search" })}
    </search>
    <p class="searchMessage" aria-live="polite">${searchStatus === "Searching Nostr…" ? '<progress aria-hidden="true" class="lookupSpinner"></progress>' : ""}${esc(searchStatus)}</p>` +
    results.join("") +
    (!searchStatus && !results.length && term ? '<p class="searchHint sub">Press Search to find shows on Nostr.</p>' : "") +
    `<button type="button" class="openMoment" data-action="open-moment">${icon("clock")}<span>Open shared moment</span>${icon("next")}</button>` +
    more;
}

function home(state: ScreenState) {
  const { current, recent, catalogStatus, where, initialized, player } = state;
  const ep = current();
  const playing = ep && player.connected && player.status === "Playing";
  const openPlayer =
    playing ||
    (ep && player.connected &&
      (player.status === "Buffering" || player.status === "Awaiting player"));
  const actionLabel = openPlayer
    ? "Open player"
    : ep
      ? player.status === "Not started" ? "Try again" : "Resume at " + formatTime(player.pendingMoment ?? where())
      : "Play episode";
  const featured = ep ?? recent[0];
  const list = recent.filter((e) => e.id !== featured?.id);
  return (
    heading(
      playing ? "Now playing" : ep ? "Continue listening" : "Recent on Nostr",
      '<span class="homeAdd">' +
        btn("show-search", "Search", { icon: "search", text: "Search" }) +
        btn("feed", "Add RSS feed", { icon: "add", text: "RSS feed" }) +
        "</span>",
    ) +
    (featured
      ? `<article class="feature">${featured.image ? cover(featured, true) : ""}<div class="featureWords"><div class="sub">${esc(featured.show)}${featured.duration ? " · " + durationLabel(featured.duration) : ""}</div>
    <h2>${btn("detail", featured.title, { id: featured.id, text: featured.title, style: "titleLink" })}</h2>${!ep
      ? `<button type="button" class="primary" data-action="play" data-id="${esc(featured.id)}" aria-label="${esc(actionLabel)}">${icon("play")}<span class="playLabel">${esc(actionLabel)}</span></button>`
      : btn(openPlayer ? "player" : "resume", actionLabel, {
      id: featured.id,
      style: "primary",
      icon: openPlayer ? "headphones" : "play",
      text: actionLabel,
    })}</div></article>`
      : "") +
    '<div class="homeFeed">' +
    (ep && list.length ? "<h2>Recent on Nostr</h2>" : "") +
    list.map((e) => row(e, undefined, episodeNote(state,e))).join("") +
    (catalogStatus ? empty(catalogStatus) : "") +
    (catalogStatus && initialized ? btn("refresh", "Refresh episodes") : "") +
    "</div>"
  );
}
export function queueView(state: ScreenState, side = false) {
  const { lib, current, find } = state;
  const l = lib.data,
    ep = current(),
    returnEp = find(l.returning);
  const remaining = l.queue.reduce<number | undefined>((total, id) => {
    const duration = find(id)?.duration;
    if (total === undefined || !duration) return undefined;
    return total + Math.max(0, duration - (l.positions[id] ?? 0));
  }, 0);
  const queueRow = (e: Episode, controls: string, index?: number) => {
    if (side) return row(e, controls, episodeNote(state, e));
    const noteId = index === undefined ? "queue-current" : "queue-item-" + index;
    const note = [
      index === undefined ? "Current episode" : "Queued #" + (index + 1),
      e.show,
      e.duration && durationLabel(e.duration),
      l.bookmarks.some((mark) => mark.id === e.id) && "Bookmark saved",
      l.offline?.includes(e.id) && "Saved offline",
      l.pendingDownloads?.includes(e.id) && "Download pending",
    ].filter(Boolean).join(" · ");
    return `<div class="episodeRow ${index === undefined ? "queueCurrent" : "queueItem"}">
      <button type="button" data-action="detail" data-id="${esc(e.id)}" class="rowTitle" aria-label="Open ${esc(e.title)}" aria-describedby="${noteId}">
        <span>${esc(e.title)}</span>
        <span class="sub" id="${noteId}">${esc(note)}</span>
      </button>
      <div class="rowActions">${controls}</div>
    </div>`;
  };
  return (
    (side ? "<h2>Up next</h2>" : '<div class="queueList">' +
      heading("Queue", l.queue.length
        ? (state.player.preview ? "" : '<span class="sub">Streaming only</span>') +
          btn("edit-queue", state.route.editingQueue ? "Done" : "Edit")
        : "")) +
    (!side && ep
      ? queueRow(ep, btn("player", "Open player", { icon: "next", style: "quiet" }))
      : "") +
    (returnEp
      ? `<div class="return">
          <button type="button" data-action="detail" data-id="${esc(returnEp.id)}" class="returnTitle" aria-label="Open ${esc(returnEp.title)}">
            <span id="return-${side ? "aside" : "main"}">${esc(returnEp.title)}</span>${icon("next")}
          </button>
          <button type="button" data-action="return" data-id="${esc(returnEp.id)}" class="inline" aria-describedby="return-${side ? "aside" : "main"}">${icon("play")}Resume at ${formatTime(l.positions[returnEp.id] ?? 0)}</button>
        </div>`
      : "") +
    l.queue
      .flatMap((id, i) => {
        const e = find(id);
        return e
          ? [
              queueRow(
                e,
                side || !state.route.editingQueue
                  ? btn("queued", "Play " + e.title, {
                      id,
                      icon: "play",
                      style: "circle",
                    })
                  : actions(
                      btn("queued", "Play " + e.title, {
                        id,
                        icon: "play",
                        style: "quiet",
                      }),
                      btn("up", "Move " + e.title + " up", {
                        id,
                        icon: "up",
                        disabled: i === 0,
                        style: "quiet",
                      }),
                      btn("down", "Move " + e.title + " down", {
                        id,
                        icon: "down",
                        disabled: i === l.queue.length - 1,
                        style: "quiet",
                      }),
                      btn("unqueue", "Remove " + e.title, {
                        id,
                        icon: "remove",
                        style: "quiet",
                      }),
                    ),
                i,
              ),
            ]
          : [];
      })
      .join("") +
    (!l.queue.length
      ? empty(
          "Your queue is empty. Open an episode and choose Play next or Add last.",
        )
      : "") +
    (!side && remaining ? `<p class="sub queueTime">${durationLabel(remaining)} left in queue</p>` : "") +
    (!side && state.route.editingQueue && l.queue.length > 2
      ? btn("finish-queue", "Done editing")
      : "") +
    (side ? "" : "</div>")
  );
}
function collection(state: ScreenState) {
  const { lib } = state;
  // A second sample must not erase the original return plan. Offer a
  // separate way back to unfinished episodes outside that plan.
  const { current, returning, queue, positions } = lib.data;
  const planned = new Set([current, returning, ...queue]);
  const unfinished = Object.entries(positions).reverse().flatMap(([id, seconds]) => {
    const episode = state.find(id);
    if (!episode || planned.has(id) || seconds <= 0) return [];
    const label = "Resume at " + formatTime(seconds) + " · " + episode.title + " · " + episode.show;
    return [btn("resume", label, { id, style: "listLink" })];
  });
  const links = actions(
    savedTexts().length ? btn("saved-texts", "Saved transcripts") : "",
    btn("downloads", "Downloads", { icon: "download", text: "Downloads" }),
    btn("bookmarks", "Bookmarks", { icon: "mark", text: "Bookmarks" }),
  );
  return (
    heading(
      "Library",
      btn("feed", "Add RSS feed", { icon: "add", text: "Add RSS feed" }),
    ) +
    links +
    "<h2>Followed shows</h2>" +
    (Object.entries(lib.data.followed).length
      ? Object.entries(lib.data.followed)
          .map(([id, title]) => {
            const label = id.startsWith("import:") ? title + " (imported)" : title;
            return btn("open-show", label, { id, text: label, style: "listLink" });
          })
          .join("")
      : empty("Open a show and choose Follow show to keep it here.")) +
    (unfinished.length ? "<h2>Other unfinished episodes</h2>" + unfinished.join("") : "")
  );
}
function episode(state: ScreenState, e: Episode) {
  const { lib } = state;
  const time = state.route.moment;
  const play = time === undefined ? "Play episode" : "Play from " + formatTime(time);
  return (
    heading("Episode", "", true) +
    cover(e, true) +
    `<div class="sub">${esc(e.show)}</div><h2 class="episodeTitle">${esc(e.title)}</h2>` +
    actions(
      btn(time === undefined ? "play" : "play-moment", play, {
        id: e.id,
        icon: "play",
        text: play,
        style: "primary",
      }),
      btn("next", "Play next", { id: e.id }),
      btn("last", "Add last", { id: e.id }),
    ) +
    actions(
      state.player.preview && lib.data.offline?.includes(e.id) ?
        btn("downloads", "Saved offline", {icon:"download", text:"Saved offline"}) :
      btn("download-info", "Download", {
        id: e.id,
        icon: "download",
        text: "Download",
      }),
      btn(
        "follow",
        lib.data.followed[e.showId] ? "Unfollow show" : "Follow show",
        { id: e.id },
      ),
    ) +
    readingLinks(e) +
    `<div class="sub">${esc(episodeNote(state,e))}</div>` +
    (e.description ? '<p class="reading">' + esc(e.description) + "</p>" : "")
  );
}
function readingLinks(e: Episode, share = "") {
  return actions(
    share,
    e.embeddedChapters?.length || e.chapters
      ? btn("chapters", "Chapters", { id: e.id })
      : "",
    e.transcript || localTranscript(e.id)
      ? btn("transcript", "Transcript", { id: e.id })
      : btn("add-text", "Add transcript", { id: e.id }),
  );
}
function playerView(state: ScreenState) {
  const { current, player, where } = state;
  const e = current();
  if (!e)
    return (
      heading("Now playing", "", true) +
      empty("Choose an episode to start listening.")
    );
  const retry = player.status === "Not started";
  const active = player.status === "Playing",
    len = player.duration || e.duration || 0,
    pending =
      player.pendingMoment === undefined ? "" : formatTime(player.pendingMoment),
    bookmarkLabel = pending ? "Bookmark " + pending : "Bookmark",
    shareLabel = pending ? "Share " + pending : "Share moment";
  return (
    heading(
      "Now playing",
      btn("tab", "Open queue", { id: "queue", icon: "queue", style: "quiet" }),
      true,
    ) +
    `<div class="trackInfo">${cover(e)}<div><div class="sub">${esc(e.show)}</div><h2 class="episodeTitle">${esc(e.title)}</h2></div></div><div class="playerState">${esc(player.connected ? player.status : retry ? "Playback didn’t start. Try again or choose another episode." : player.status === "Stopped" ? "Playback stopped. Resume to reconnect." : "Ready to resume")}${player.status === "Awaiting player" ? " · Use Play on the shell player." : ""}</div>
    ${player.restoringPosition === undefined ? "" : `<div class="sub">Saved position ${formatTime(player.restoringPosition)} · ${player.actions.includes("seek") ? "Waiting for seek confirmation." : "Waiting for the player to allow seeking."}</div>`}
    ${len ? `<label class="seek"><span class="sr">Seek in episode</span><input id="scrub" type="range" min="0" max="${len}" value="${where()}" step="1" ${player.actions.includes("seek") ? "" : "disabled"}></label>` : ""}
    <div class="times"><span data-position>${formatTime(where())}</span><span>${len ? formatTime(len) : "Duration unavailable"}</span></div>` +
    '<div class="transport">' +
    btn("rewind", "Back 15 seconds", {
      icon: "rewind",
      text: "15s",
      disabled: !player.actions.includes("seek"),
    }) +
    btn("toggle", retry ? "Try again" : active ? "Pause" : "Resume", {
      icon: active ? "pause" : "play",
      style: "heroControl",
    }) +
    btn("mark", pending ? bookmarkLabel : "Bookmark this moment", {
      icon: "mark",
      text: bookmarkLabel,
    }) +
    "</div>" +
    readingLinks(e, shareRef(e) ? btn("share", shareLabel, {
      icon: "share", text: pending ? shareLabel : "Share",
    }) : "") +
    (player.preview ? btn("controls", "Playback controls", {
      icon: "clock", text: (player.listening?.rate ?? 1) + "× · Sleep timer",
    }) : btn("controls", "Speed and sleep timer unavailable", {
      icon: "clock", text: "Speed & sleep unavailable",
    })) +
    (!shareRef(e) ? empty("Private listening. Bookmarks stay here. Public sharing is unavailable.") : "")
  );
}
export function marks(state: ScreenState, side = false) {
  const { lib, find } = state;
  const all = lib.data.bookmarks;
  return (
    (side
      ? "<h2>Private bookmarks</h2>"
      : heading("Bookmarks", "", true) + empty("Private on this device.")) +
    (all.length
      ? all
          .slice(0, side ? 3 : all.length)
          .map((m, i) => {
            const ep = find(m.id);
            return ep
              ? row(
                  ep,
                  actions(
                    btn("moment", "Play at " + formatTime(m.time), {
                      id: String(i),
                      text: formatTime(m.time),
                    }),
                    !side && shareRef(ep)
                      ? btn("share-bookmark", "Share bookmark at " + formatTime(m.time), {
                          id: String(i),
                          icon: "share",
                          style: "quiet",
                        })
                      : "",
                    side
                      ? ""
                      : btn("unmark", "Remove bookmark", {
                          id: String(i),
                          icon: "remove",
                          style: "quiet",
                        }),
                  ),
                )
              : "";
          })
          .join("")
      : empty("Tap Bookmark while listening to keep a moment here."))
  );
}
export function content(state: ScreenState) {
  const {
    find,
    route,
    lib,
    feedLoading,
    feedUrl,
    feedError,
    passages,
    search,
    readingStatus,
    draft,
    player,
  } = state;
  const feed = route.show;
  const e = find(route.id);
  switch (route.view) {
    case "shared-moment":
      return e ? episode(state, e) : sharedMomentForm(route.moment !== undefined);
    case "show-search":
      return searchView(state);
    case "home":
      return home(state);
    case "queue":
      return queueView(state);
    case "library":
      return collection(state);
    case "player":
      return playerView(state);
    case "bookmarks":
      return marks(state);
    case "episode":
      return e
        ? episode(state, e)
        : heading("Episode", "", true) + empty("This episode is unavailable.");
    case "downloads":
      if (player.preview) {
        const saved = lib.data.offline ?? [];
        const pending = lib.data.pendingDownloads ?? [];
        const rows = (ids: string[], complete: boolean) => ids.map(id => {
          const ep = lib.data.episodes[id];
          if (!ep) return "";
          return row(ep, undefined, episodeNote(state, ep)) + actions(
            complete ? "" : btn("forget-pending", "Remove request", {id, disabled:player.downloading}),
            btn(complete ? "remove-download" : "download-info",
              complete ? "Remove offline audio" : lib.data.pendingWifi?.includes(id) ? "Retry on Wi-Fi" : "Retry download", {id,disabled:player.downloading}));
        }).join("");
        return heading("Downloads", "", true) +
          '<div class="setting"><label><input type="checkbox" id="wifi" ' +
          (lib.data.wifi ? "checked" : "") + '> Download my queue on Wi-Fi</label></div>' +
          (player.downloadStatus ? '<p aria-live="polite">' + esc(player.downloadStatus) + '</p>' : "") +
          (player.downloading ? btn("cancel-download", "Cancel download") :
            lib.data.wifi ? btn("save-queue", "Save next four on Wi-Fi", {disabled:!lib.data.queue.length}) : "") +
          "<p>Removing audio or a request keeps your queue, progress, bookmarks and subscriptions.</p>" +
          (lib.data.previousCopies?.length ? "<h2>Previous versions</h2>" +
            lib.data.previousCopies.map((item, i) => btn("remove-previous", "Remove old audio for " + item.title,
              {id:String(i), disabled:player.downloading})).join("") : "") +
          (pending.length && !player.downloading ? "<p>Incomplete downloads need your approval to retry.</p>" : "") +
          (pending.length ? "<h2>Pending</h2>" + rows(pending, false) : "") +
          (saved.length ? "<h2>Saved offline</h2>" + rows(saved, true) :
            empty(player.independentSaves ? "Choose Download on an episode to save it here." :
              "Choose Download on an episode to save it here. Keep Podcast open while saving."));
      }
      return (
        heading("Downloads", "", true) +
        `<div class="setting"><label><input type="checkbox" id="wifi" ${lib.data.wifi ? "checked" : ""}> Download my queue on Wi-Fi</label></div>` +
        empty(
          "This shell has no durable episode-download service. Your preference is saved. Streaming and bookmarks remain available.",
        )
      );
    case "controls":
      if (player.preview) {
        const s = player.listening;
        return heading("Playback controls", "", true) +
          (!s?.ready ? empty("Start the episode to use these controls.") : "") +
          "<h2>Speed for this show</h2>" +
          actions(...[1,1.25,1.5,2].map(rate => btn("rate", rate + "×", {
            id:String(rate), style:s?.rate === rate ? "primary" : "", disabled:!s?.ready || rate > 1 && !s.fast,
          }))) +
          "<h2>Sleep timer</h2>" +
          actions(...(["off","15","30","60","end"] as const).map(mode => btn("timer",
            mode === "off" ? "Off" : mode === "end" ? "End of episode" : mode + " min",
            {id:mode, style:s?.sleep === mode ? "primary" : "", disabled:!s?.ready}))) +
          btn("back", "Return to player");
      }
      return (
        heading("Playback controls", "", true) +
        empty(
          "The current media connection does not provide playback speed or a sleep timer that can run with the screen locked.",
        ) +
        btn("back", "Return to player")
      );
    case "feed": {
      const updating = route.id?.startsWith("import:");
      const local = route.id?.startsWith("import:private:");
      return (
        heading(updating ? "Refresh from XML" : "Add RSS feed", "", true) +
        (updating ? "" :
          `<div class="feedForm"><label for="feedURL">Public feed URL</label><input id="feedURL" type="url" required autocomplete="off" value="${esc(feedUrl)}"><p class="sub">Open a public podcast feed from its publisher.</p><button type="button" data-action="preview-feed" class="primary" ${feedLoading ? "disabled" : ""}>${feedLoading ? "Opening feed…" : "Preview feed"}</button></div>` +
          (feedError ? empty(feedError) : "") +
          "<h2>Paste a saved feed</h2>") +
        `<div class="feedForm">
          <p class="sub" id="pasteHint">Imported shows update only when you paste new XML.</p>
          <label for="feedXML">RSS or Atom XML</label>
          <textarea id="feedXML" rows="5" required aria-describedby="pasteHint" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none"></textarea>
          ${local ? "" : `<label for="importURL">Original feed URL</label>
          <input id="importURL" type="url" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" ${updating ? `readonly value="${esc(route.id!.slice(7))}"` : 'aria-describedby="originHint"'}>
          ${updating ? "" : '<p id="originHint" class="sub">Enter a public HTTPS address only if the feed has no self link.</p>'}`}
          ${route.importProblem ? `<p id="importProblem" class="empty">${esc(route.importProblem)}</p>` : ""}
          ${local ? "" : btn("import-feed", updating ? "Update feed" : "Import feed", { style: "primary", disabled: feedLoading })}
          ${!updating || local ? `<p class="sub">For membership XML, import privately. Feed and page links are discarded. Only public HTTPS audio is kept. No sharing or automatic updates.</p>
          ${btn("import-private", local ? "Update privately" : "Import privately", { disabled: feedLoading })}` : ""}
        </div>`
      );
    }
    case "show":
      return (
        heading("Show", "", true) +
        (feed
          ? `<h2 class="episodeTitle">${esc(feed.title)}</h2>` +
            (feed.id.startsWith("import:")
              ? '<p class="sub">Imported feed · Public sharing unavailable</p>' +
                btn("refresh-import", "Refresh from XML", { id: feed.id })
              : "") +
            btn(
              "follow-show",
              lib.data.followed[feed.id] ? "Unfollow show" : "Follow show",
              { style: "primary" },
            ) +
            "<h3>Episodes</h3>" +
            feed.episodes.map((e) => row(e, undefined, episodeNote(state,e))).join("") +
            (feed.loading
              ? '<p class="empty">Loading episodes… <progress aria-label="Loading episodes"></progress></p>'
              : feed.message
                ? `<p aria-live="polite">${esc(feed.message)}</p>` +
                  btn("open-show", "Retry episodes", { id: feed.id })
                : "") +
            (!feed.loading && !feed.message && !feed.episodes.length
              ? empty("This show has no playable episodes.")
              : "")
          : "")
      );
    case "add-text":
      return route.id && (e || localTranscript(route.id)) ? transcriptForm(route.id,e) : empty("This episode is unavailable.");
    case "saved-texts":
      return heading("Saved transcripts","",true) + (savedTexts().map(({id,title}) =>
        btn(find(id) ? "transcript" : "add-text",title,{id,style:"listLink"})
      ).join("") || empty("No saved transcripts."));
    case "chapters":
    case "transcript": {
      const term = search.trim().toLowerCase();
      const highlighted = (text: string) => {
        if (!term) return esc(text);
        const start = text.toLowerCase().indexOf(term);
        const end = start + term.length;
        return esc(text.slice(0,start)) + "<mark>" + esc(text.slice(start,end)) + "</mark>" + esc(text.slice(end));
      };
      const matches = passages
        .map((p, i) => ({ ...p, i }))
        .filter((p) => p.text.toLowerCase().includes(term));
      return (
        heading(
          route.view === "chapters" ? "Chapters" : "Transcript",
          "",
          true,
        ) +
        `<h2>${esc(e?.title)}</h2>` +
        (route.view === "transcript" && e && localTranscript(e.id)
          ? btn("add-text","Edit transcript",{id:e.id})
          : route.view === "transcript" && e && readingStatus && !passages.length
          ? btn("add-text","Add transcript",{id:e.id})
          : "") +
        (route.view === "transcript"
          ? `<label for="findText">Find a phrase</label><input type="search" id="findText" value="${esc(search)}">`
          : "") +
        (term && matches.length ? `<p class="sub" aria-live="polite">${matches.length} matching ${matches.length === 1 ? "passage" : "passages"}</p>` : "") +
        (readingStatus
          ? empty(readingStatus)
          : matches.length
            ? matches
                .map(
                  (p) =>
                    `<div class="passage">${p.time !== undefined ? btn("cue", "Play from " + formatTime(p.time), { id: String(p.i), text: formatTime(p.time), style: "cue", disabled: e?.id === lib.data.current && player.connected && !player.actions.includes("seek") }) : ""}<p>${highlighted(p.text)}</p></div>`,
                )
                .join("")
            : empty("No matching passages."))
      );
    }
    case "share":
      return (
        heading("Share moment", "", true) +
        (draft
          ? `<div class="sub">Audience</div><h2>Public on Nostr</h2><div class="shareBody">${esc(draft.content)}</div>` +
            actions(
              btn(
                "post",
                draft.state === "sending"
                  ? "Waiting for review…"
                  : "Review post in shell",
                { style: "primary", disabled: draft.state !== "ready" },
              ),
              btn("cancel-share", "Cancel"),
            ) +
            (draft.tags.length
              ? `<p class="sub">Public episode identifier · ${esc(draft.tags[0]?.[1])}</p>`
              : "") +
            (draft.tags[0]?.[0] === "q" && draft.tags[0][2]
              ? `<p class="sub">Episode relay · ${esc(draft.tags[0][2])}</p>`
              : "") +
            (draft.state === "uncertain"
              ? empty(
                  "Delivery is unconfirmed. Check your public posts before sharing again.",
                )
              : "")
          : empty("No public episode selected."))
      );
  }
}
