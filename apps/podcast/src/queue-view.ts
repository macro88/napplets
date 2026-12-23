import { formatTime, type Episode } from "./catalog.ts";
import { bars, remaining } from "./common-view.ts";
import { lengthLabel, metaLine } from "./home.ts";
import { button, cover, empty, escape as esc, icon } from "./presentation.ts";
import { queueTotal, totalLabel } from "./upnext.ts";
import type { ScreenState } from "./views.ts";

function returning(episode: Episode, time: number, side: boolean) {
  const { id, title, show } = episode;
  const name = side ? "return-aside" : "return-main";
  return `<section class="card return">
    <div class="return-heading"><span class="return-icon">${icon("return")}</span>
      <h2>Then back to where you were</h2>
    </div>
    <div class="row">
      ${cover(episode)}
      <div class="row-words rowWords">
        <button type="button" class="row-title returnTitle" aria-label="Open ${esc(title)}" data-action="detail" data-id="${esc(id)}"><span id="${name}">${esc(title)}</span></button>
        <span class="meta sub">${esc(show)} · from ${formatTime(time)}</span>
      </div>
      <button type="button" class="secondary" data-action="return" data-id="${esc(id)}" aria-label="Resume at ${formatTime(time)}" aria-describedby="${name}">Resume</button>
    </div>
  </section>`;
}

function playOrEdit(ep: Episode, index: number, count: number, edit: boolean) {
  const { id, title } = ep;
  const play = button("queued", "Play " + title, { id, icon: "play", style: "icon-button" });
  return edit ? `<div class="edit-actions">${play}
    ${button("up", "Move " + title + " up", { id, icon: "up", disabled: !index, style: "icon-button" })}
    ${button("down", "Move " + title + " down", { id, icon: "down", disabled: index === count - 1, style: "icon-button" })}
    ${button("unqueue", "Remove " + title, { id, icon: "remove", style: "icon-button" })}
  </div>` : play;
}

export function queueView(state: ScreenState, side = false) {
  const { lib: { data }, current, find, player } = state;
  const ep = current();
  const resume = find(data.returning);
  const queued = data.queue.flatMap(id => find(id) ?? []);
  const count = queued.length;
  const total = count === data.queue.length ? queueTotal(queued) : null;
  const editing = !side && !!state.route.editingQueue;
  function item(e: Episode, index?: number) {
    const active = index === undefined;
    const offline = player.preview && data.offline?.includes(e.id);
    const downloading = player.preview && data.pendingDownloads?.includes(e.id);
    const note = metaLine([e.show, !active && e.duration ? lengthLabel(e.duration) : undefined,
      data.bookmarks.some(mark => mark.id === e.id) ? "Bookmark saved" : undefined,
      offline ? "Saved offline" : downloading ? "Download pending" : undefined]);
    return `<div class="row episodeRow ${active ? "playing queueCurrent" : "queueItem"}">
      ${cover(e)}
      <div class="row-words rowWords">
        <button type="button" class="row-title rowTitle" data-action="detail" data-id="${esc(e.id)}" aria-label="Open ${esc(e.title)}"><span>${esc(e.title)}</span></button>
        <span class="sub meta"><span class="sr">${active ? "Current episode" : "Queued #" + (index + 1)} · </span>${esc(note)}${active ? ` · <span class="time-left tabular">${remaining(e, state.where())}</span>` : ""}</span>
      </div>
      ${active ? `<button type="button" data-action="player" aria-label="Open player" class="quiet">${bars(player.status === "Playing")}</button>` : playOrEdit(e, index, count, editing)}
    </div>`;
  }
  return `<section class="queueList">
    <header class="toolbar">
      ${side ? "<h2>Up next</h2>" : '<h1 class="screen-title">Up next</h1>'}
      ${total ? `<span class="meta queueTime">${totalLabel(total)}</span>` : ""}
      ${side || !count ? "" : editing ? button("finish-queue","Done") : button("edit-queue","Edit")}
    </header>
    ${!side && ep ? item(ep) : ""}
    ${resume ? returning(resume, data.positions[resume.id] ?? 0, side) : ""}
    ${count ? queued.map((e, i) => item(e, i)).join("") : empty("Nothing queued yet. Open an episode and choose Add last, or use + on a shared post.")}
    ${editing && count > 2 ? button("finish-queue", "Done editing") : ""}
  </section>`;
}
