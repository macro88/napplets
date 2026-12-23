import { homeView } from "./home-view.ts";
import type { HomeTab } from "./home.ts";
import type { SharedPost } from "./shared.ts";
import { queueBadge } from "./upnext.ts";
import { queueView } from "./queue-view.ts";
import { showView } from "./show-view.ts";
import { playerView, readingPanel } from "./player-view.ts";
export { queueView };
export { updatePlayback } from "./player-view.ts";
import { sharedMomentForm } from "./shared-moment.ts";
import { localTranscript, transcriptForm, savedTexts } from "./transcripts.ts";
import { isFinished, type LibraryStore } from "./library.ts";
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
export type Route = {
  view: View;
  editingQueue?: boolean;
  playerTab?: "chapters" | "transcript" | "details";
  showTab?: "episodes" | "about" | "shared";
  confirmUnfollow?: boolean;
  more?: boolean;
  id?: string;
  show?: Show;
  moment?: number;
  importProblem?: string;
  chapters?: Passage[];
  reading?: { passages: Passage[]; status: string; search: string };
};
export type ShareDraft = {
  shareShow?: boolean;
  ep?: Episode;
  time: number;
  content: string;
  tags: string[][];
  state: "ready" | "sending" | "uncertain";
};
export type Show = Feed & {
  hosts?: string[];
  shareText?: string;
  loading?: boolean;
  message?: string;
};
export interface ScreenState {
  route: Route;
  recent: Episode[];
  starters: Episode[];
  followedNew: Episode[];
  shared: SharedPost[];
  profiles: Map<string, { name: string; picture?: string }>;
  homeTab: HomeTab;
  showAll: boolean;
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
  const active = state.route.view;
  const count = queueBadge(state.lib.data);
  const pages = ["home", "search", "queue", "library"] as const;
  return '<nav aria-label="Main">' + pages.map(page => {
    const search = page === "search";
    const current = page === active || (search && active === "show-search") ||
      (page === "library" && ["downloads", "bookmarks", "saved-texts"].includes(active));
    const label = page[0]!.toUpperCase() + page.slice(1);
    const badge = count && page === "queue" ? `<span class="badge" aria-hidden="true">${count}</span>` : "";
    return `<button type="button" data-action="${search ? "show-search" : "tab"}" data-id="${page}"
      ${page === "queue" ? 'aria-label="Open queue"' : ""}
      ${current ? 'aria-current="page"' : ""}><span class="nav-icon">${icon(page)}${badge}</span>${label}</button>`;
  }).join("") + "</nav>";
}
function episodeNote(state: ScreenState, ep: Episode) {
  const { queue, bookmarks } = state.lib.data;
  const at = queue.indexOf(ep.id);
  const saved = bookmarks.some(m => m.id === ep.id);
  return [ep.show, ep.duration && durationLabel(ep.duration),
    at >= 0 && "Queued #" + (at + 1), saved && "Bookmark saved",
    state.player.preview && state.lib.data.offline?.includes(ep.id) ? "Saved offline" :
    state.player.preview && state.lib.data.pendingDownloads?.includes(ep.id) && "Download pending"].filter(Boolean).join(" · ");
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
      local.map(e => row(e, undefined, episodeNote(state, e), isFinished(state.lib.data, e.id))).join("") + "</section>"
    : "";
  return heading("Search shows", "", true) +
    `<search class="showLookup">
      <label class="sr" for="showTerm">Show name</label>
      <input type="search" id="showTerm" value="${esc(showTerm)}" maxlength="100" placeholder="Show name" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
      ${btn("submit-search", "Search shows", { style: "primary", icon: "search" })}
    </search>
    <p class="message searchMessage" aria-live="polite">${searchStatus === "Searching Nostr…" ? '<progress aria-hidden="true" class="lookupSpinner"></progress>' : ""}${esc(searchStatus)}</p>` +
    results.join("") +
    (!searchStatus && !results.length && term ? '<p class="searchHint sub">Press Search to find shows on Nostr.</p>' : "") +
    `<button type="button" class="openMoment" data-action="open-moment">${icon("clock")}<span>Open shared moment</span>${icon("next")}</button>` +
    more;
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
    `${btn("open-show", e.show, { id: e.showId, style: "link" })}<h2 class="episodeTitle">${esc(e.title)}</h2>` +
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
      btn("download-info", state.player.preview ? "Download" : "Offline options", {
        id: e.id,
        icon: "download",
        text: state.player.preview ? "Download" : "Offline options",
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
                          style: "icon-button",
                        })
                      : "",
                    side
                      ? ""
                      : btn("unmark", "Remove bookmark", {
                          id: String(i),
                          icon: "remove",
                          style: "icon-button",
                        }),
                  ),
                  undefined,
                  isFinished(lib.data, ep.id),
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
      return homeView(state);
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
          return row(ep, undefined, episodeNote(state, ep), isFinished(state.lib.data, ep.id)) + actions(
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
        empty("When you start an episode, choose Save offline if your player offers it.") +
        empty("To free space, look for Remove offline audio in the player’s speaker menu. Podcast can’t list copies saved by your player.")
      );
    case "controls":
      if (player.preview) {
        const s = player.listening;
        return heading("Playback controls", "", true) +
          (!s?.ready ? empty("Start the episode to use these controls.") : "") +
          "<h2>Speed for this show</h2>" +
          actions(...[1,1.25,1.5,2].map(rate => btn("rate", rate + "×", {
            id:String(rate), pressed:s?.rate === rate, disabled:!s?.ready || rate > 1 && !s.fast,
          }))) +
          "<h2>Sleep timer</h2>" +
          actions(...(["off","15","30","60","end"] as const).map(mode => btn("timer",
            mode === "off" ? "Off" : mode === "end" ? "End of episode" : mode + " min",
            {id:mode, pressed:s?.sleep === mode, disabled:!s?.ready}))) +
          btn("back", "Return to player");
      }
      return (
        heading("Playback controls", "", true) +
        empty(
          "Open the speaker menu in your player to change speed or set a sleep timer. Options vary by player.",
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
          ${local ? "" : btn("import-feed", updating ? "Update feed" : "Import feed", { style: updating ? "primary" : "secondary", disabled: feedLoading })}
          ${!updating || local ? `<p class="sub">For membership XML, import privately. Feed and page links are discarded. Only public HTTPS audio is kept. No sharing or automatic updates.</p>
          ${btn("import-private", local ? "Update privately" : "Import privately", { disabled: feedLoading })}` : ""}
        </div>`
      );
    }
    case "show":
      return feed ? showView(state, feed) : heading("Show", "", true);
    case "add-text":
      return route.id && (e || localTranscript(route.id)) ? transcriptForm(route.id,e) : empty("This episode is unavailable.");
    case "saved-texts":
      return heading("Saved transcripts","",true) + (savedTexts().map(({id,title}) =>
        btn(find(id) ? "transcript" : "add-text",title,{id,style:"listLink"})
      ).join("") || empty("No saved transcripts."));
    case "chapters":
    case "transcript":
      return heading(route.view === "chapters" ? "Chapters" : "Transcript", "", true) +
        `<h2>${esc(e?.title)}</h2>` + readingPanel(state, route.view, e);
    case "share":
      return (
        heading(draft?.shareShow ? "Share show" : "Share moment", "", true) +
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
            (!draft.shareShow && draft.tags.length
              ? `<p class="sub">Public episode identifier · ${esc(draft.tags[0]?.[1])}</p>`
              : "") +
            (!draft.shareShow && draft.tags[0]?.[0] === "q" && draft.tags[0][2]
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
