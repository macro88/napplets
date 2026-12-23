import type { Episode } from "./catalog.ts";
import { formatTime } from "./catalog.ts";
import { ageLabel, lengthLabel, metaLine, timeLeftLabel } from "./home.ts";
import { button, cover, escape as esc } from "./presentation.ts";
import type { ScreenState } from "./views.ts";
import type { SharedPost } from "./shared.ts";

export function mast(image: string | undefined, title: string, overlay = "", tools = "") {
  const fallback = esc(Array.from(title.trim())[0]?.toUpperCase());
  return `<div class="artwork">
    <div class="banner${image ? "" : " no-art"}" aria-hidden="true" data-cover="${esc(image)}"></div>
    ${overlay && `<div class="overlay-bar">${overlay}</div>`}
    <div class="portrait-row">
      <div class="portrait no-art" aria-hidden="true" data-cover="${esc(image)}"><span>${fallback}</span></div>
      ${tools}
    </div>
  </div>`;
}

export function tabs(
  label: string, action: string, active: string,
  items: [string, string, number?][],
) {
  return `<nav aria-label="${label}" class="tabs">${items.map(([id, text, count]) =>
    `<button type="button" data-action="${action}" data-id="${id}" aria-pressed="${active === id}">${text}${count ? ` <span class="count">${count}</span>` : ""}</button>`,
  ).join("")}</nav>`;
}

export function remaining(ep: Episode, time: number) {
  return ep.duration ? timeLeftLabel(ep.duration, time) : formatTime(time);
}

export function bars(playing: boolean) {
  return `<span class="eq${playing ? " moving" : ""}" aria-hidden="true"><span></span><span></span><span></span></span>`;
}

function attachment(state: ScreenState, entry: SharedPost, ep: Episode) {
  const start = entry.startAt;
  const from = start !== null && (!ep.duration || start < ep.duration) &&
    (!state.player.connected || state.player.actions.includes("seek"));
  const info = metaLine([ep.show, from ? "from " + formatTime(start!) : ep.duration ? lengthLabel(ep.duration) : undefined]);
  return `<div class="attachment">
    ${cover(ep)}
    <div class="row-words rowWords">
      ${button("detail", "Open " + ep.title, { id: ep.id, text: ep.title, style: "row-title rowTitle" })}
      <span class="sub meta">${esc(info)}</span>
    </div>
    <div class="card-tools">
      ${button("last", "Add to queue", { id: ep.id, icon: "plus", style: "icon-button" })}
      ${button("play-shared", "Play " + ep.title, { id: entry.id, icon: "play", style: "icon-button" })}
    </div>
  </div>`;
}

export function sharedPanel(state: ScreenState, posts: SharedPost[]) {
  const now = Math.floor(Date.now() / 1000);
  return posts.map(entry => {
    const ep = state.find(entry.episodeId);
    if (!ep) return "";
    const profile = state.profiles.get(entry.author);
    const name = profile?.name || entry.author.slice(0, 12) + "…";
    return `<article class="note">
      <header class="note-head">
        <span class="mini-avatar" data-cover="${esc(profile?.picture)}" aria-hidden="true"><span>${esc(Array.from(name)[0])}</span></span>
        <strong>${esc(name)}</strong><span class="meta">${ageLabel(entry.createdAt, now)}</span>
      </header>
      <p class="note-text">${esc(entry.text)}</p>
      ${attachment(state, entry, ep)}
    </article>`;
  }).join("");
}
