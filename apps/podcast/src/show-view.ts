import { publicUrl, type Episode } from "./catalog.ts";
import { bars, mast, remaining, sharedPanel, tabs } from "./common-view.ts";
import { lengthLabel, metaLine } from "./home.ts";
import { isFinished, isStarted } from "./library.ts";
import { button, empty, escape as esc, progress } from "./presentation.ts";
import { byline, showActions } from "./show.ts";
import type { ScreenState, Show } from "./views.ts";

function showEpisode(state: ScreenState, ep: Episode) {
  const current = state.current()?.id === ep.id;
  const date = new Date(ep.published * 1000);
  const info = metaLine([
    ep.published && Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-GB",
      { day: "numeric", month: "short", timeZone: "UTC" }) : undefined,
    ep.duration ? lengthLabel(ep.duration) : undefined,
    isFinished(state.lib.data, ep.id) ? "Played" : undefined,
  ]);
  const time = state.where();
  const label = "Play " + ep.title;
  return `<div class="row episodeRow show-episode${current ? " playing" : ""}">
    <div class="row-words rowWords">
      <span class="meta sub">${esc(info)}</span>
      ${button("detail", "Open " + ep.title, { id: ep.id, text: ep.title, style: "row-title rowTitle" })}
      ${ep.description ? `<p class="summary clamp">${esc(ep.description)}</p>` : ""}
      ${current ? `<div class="remaining">${progress(time, ep.duration)}
        <span class="time-left meta tabular">${remaining(ep, time)}</span></div>` : ""}
    </div>
    ${current ? `<button type="button" class="quiet" data-action="player" aria-label="Open player">${bars(state.player.status === "Playing")}</button>`
      : button("play", label, { id: ep.id, icon: "play", style: "icon-button" })}
  </div>`;
}

function choices(state: ScreenState, show: Show) {
  const started = show.episodes.some(ep => isStarted(state.lib.data, ep.id));
  const following = !!state.lib.data.followed[show.id];
  const { primary, secondary } = showActions(started, following);
  function action(type: string, style: string) {
    if (type === "play-newest") {
      return show.episodes.length ? button(type, "Play newest", { icon: "play", text: "Play newest", style }) : "";
    }
    return button("follow-show", following ? "Following" : "Follow",
      { icon: following ? undefined : "plus", text: following ? "Following" : "Follow", style });
  }
  if (state.route.confirmUnfollow && following) {
    return `<section class="card unfollow">
      <h2>Stop following ${esc(show.title)}?</h2>
      <p>New episodes will stop appearing in New.</p>
      <div class="actions">${button("confirm-unfollow", "Unfollow")}${button("keep-following", "Keep following")}</div>
    </section>`;
  }
  return `<div class="actions">${action(primary, "primary")}${action(secondary, "secondary")}</div>`;
}

function episodes(state: ScreenState, show: Show) {
  const list = show.episodes.map(ep => showEpisode(state, ep)).join("");
  if (show.loading) return list + '<p class="empty">Loading episodes… <progress aria-label="Loading episodes"></progress></p>';
  if (show.message) return list + `<p aria-live="polite">${esc(show.message)}</p>` +
    button("open-show", "Retry episodes", { id: show.id });
  return list || empty("This show has no playable episodes.");
}

export function showView(state: ScreenState, show: Show) {
  const { title, id, description } = show;
  const imported = id.startsWith("import:");
  const back = button("back", "Back", { icon: "back", style: "icon-button glass" });
  const share = show.shareText && !imported ? button("share-show", "Share show", { icon: "share", style: "icon-button" }) : "";
  const host = byline(show.hosts ?? [], id.startsWith("rss:") ? id.slice(4) : undefined);
  const website = !imported && show.website && publicUrl(show.website);
  const posts = state.shared.filter(entry => state.find(entry.episodeId)?.showId === id);
  const items: [string, string, number?][] = [["episodes","Episodes"], ["about","About"]];
  if (posts.length) items.push(["shared", "Shared", posts.length]);
  const tab = state.route.showTab === "shared" && posts.length ? "shared" :
    state.route.showTab === "about" ? "about" : "episodes";
  const expanded = state.route.more || tab === "about";
  const body = tab === "episodes" ? episodes(state, show) : tab === "shared" ? sharedPanel(state, posts) :
    `<p class="reading">${esc(description || "No description available.")}</p>`;
  return `<section class="show">
    ${mast(imported ? undefined : show.image, title, back, share)}
    <h1>${esc(title)}</h1>
    ${host ? `<p class="meta byline">${esc(host)}</p>` : ""}
    ${description && tab !== "about" ? `<div class="show-description">
      <p class="summary ${expanded ? "" : "clamp"}">${esc(description)}</p>
      ${description.length > 70 ? button("more-show", expanded ? "Less" : "More", { style: "link" }) : ""}</div>` : ""}
    ${website ? button("website", new URL(website).hostname, { style: "link", icon: "link", text: new URL(website).hostname }) : ""}
    ${imported ? '<p class="sub">Imported feed · Public sharing unavailable</p>' +
      button("refresh-import", "Refresh from XML", { id }) : ""}
    ${choices(state, show)}
    ${tabs("Show", "show-tab", tab, items)}
    ${body}
  </section>`;
}
