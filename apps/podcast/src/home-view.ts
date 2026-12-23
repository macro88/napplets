import { formatTime, type Episode } from "./catalog.ts";
import { ageLabel, chooseTop, homeTabs, lengthLabel, metaLine, type TopChoice } from "./home.ts";
import { isFinished, isFirstVisit } from "./library.ts";
import { button, empty, escape as esc, progress, row } from "./presentation.ts";
import { mast, remaining, sharedPanel, tabs } from "./common-view.ts";
import type { ScreenState } from "./views.ts";

function featured(state: ScreenState, choice: TopChoice) {
  const ep = choice.episode;
  const continuing = choice.kind === "continue";
  const label = continuing ? "Continue · " : choice.kind === "new" ? "New from " : "Start here · ";
  const at = continuing ? choice.position : 0;
  const open = continuing && state.current()?.id === ep.id && state.player.connected &&
    ["Playing", "Awaiting player", "Buffering"].includes(state.player.status);
  const verb = open ? "Open player" : continuing ? "Resume" : "Play episode";
  const title = button("detail", ep.title, { id: ep.id, text: ep.title, style: "titleLink" });
  const description = [ep.description?.trim(), ep.duration ? lengthLabel(ep.duration) : ""].filter(Boolean).join(" ");
  return `<section class="top" data-id="${esc(ep.id)}">
    ${mast(ep.image, ep.show)}
    <p class="context meta">${label}${esc(ep.show)}</p>
    <h1>${title}</h1>
    ${continuing ? `<div class="remaining">${progress(at, ep.duration)}<span class="time-left meta tabular">${remaining(ep, at)}</span></div>`
      : description && `<p class="summary">${esc(description)}</p>`}
    <div class="actions">
      ${button(open ? "player" : continuing ? "resume" : "play", open || !continuing ? verb : "Resume at " + formatTime(at), {
        id: ep.id, style: "primary", icon: open ? "headphones" : "play", text: verb,
      })}
      ${choice.kind === "start" ? button("open-show", "About the show", { id: ep.showId }) : ""}
    </div>
  </section>`;
}

function addFeed() {
  return `<p class="add-feed">Already listen in another app? ${button("feed", "Add RSS feed", { style: "link" })}</p>`;
}

export function homeView(state: ScreenState) {
  const { lib: { data }, recent, catalogStatus, followedNew, shared, find, starters } = state;
  const first = isFirstVisit(data);
  const choice = chooseTop(data, find, followedNew, starters);
  const options = homeTabs({ identity: !!shared.length, following: !!Object.keys(data.followed).length, sharedCount: shared.length });
  const tab = options.includes(state.homeTab) ? state.homeTab : "explore";
  const now = Math.floor(Date.now() / 1000);
  function entry(ep: Episode) {
    const label = metaLine([ep.show, ep.duration ? lengthLabel(ep.duration) : undefined,
      ep.published ? ageLabel(ep.published, now) : undefined]);
    return row(ep, undefined, label, isFinished(data, ep.id));
  }
  const list = recent.filter(e => e.id !== choice?.episode.id);
  const extra = list.length > 8 && !state.showAll;
  const heading = options.length > 1
    ? tabs("Browse episodes", "home-tab", tab, options.map(id =>
        id === "new" ? [id, "New", followedNew.length] : [id, id === "shared" ? "Shared" : "Explore"]))
    : `<div class="section-head"><h2>New on Nostr</h2>${extra ? button("see-all","See all",{style:"link"}) : ""}</div>`;
  function panel() {
    if (tab === "shared") return sharedPanel(state, shared);
    if (tab === "new") return followedNew.map(entry).join("") ||
      empty("New episodes from shows you follow appear here.") + button("show-search", "Find shows", { style: "link" });
    return (first ? "" : addFeed()) +
      list.slice(0, extra && options.length === 1 ? 8 : undefined).map(entry).join("") +
      (catalogStatus ? empty(catalogStatus) + button("refresh","Refresh episodes") : "");
  }
  return (choice ? featured(state, choice) : '<h1 class="sr screen-title">Home</h1>') +
    (first ? addFeed() : "") + `<section class="homeFeed">${heading}${panel()}</section>`;
}
