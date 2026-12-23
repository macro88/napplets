import { formatTime, shareRef, type Episode, type Passage } from "./catalog.ts";
import { chapterAt, chapterSegments, type Segment } from "./chapters.ts";
import { mast, tabs } from "./common-view.ts";
import { timeLeftLabel } from "./home.ts";
import { button, empty, escape as esc, heading, percent, progress } from "./presentation.ts";
import { localTranscript } from "./transcripts.ts";
import type { ScreenState } from "./views.ts";

function activeLine(passages: Passage[], position: number) {
  let active = -1;
  let latest = -1;
  passages.forEach(({ time }, index) => {
    if (time !== undefined && time <= position && time > latest) {
      latest = time;
      active = index;
    }
  });
  return active;
}

export function readingPanel(state: ScreenState, kind: "transcript" | "chapters", ep?: Episode) {
  const { player, passages, search, readingStatus } = state;
  const transcript = kind === "transcript";
  const term = transcript ? search.trim().toLowerCase() : "";
  const playing = !!ep && ep.id === state.current()?.id;
  const canSeek = !playing || (!player.connected && state.route.view !== "player") || player.actions.includes("seek");
  const active = playing ? activeLine(passages, state.where()) : -1;
  const saved = ep && localTranscript(ep.id);
  const edit = transcript && ep && (saved || (readingStatus && !passages.length))
    ? button("add-text", saved ? "Edit transcript" : "Add transcript", { id: ep.id }) : "";
  const lines = passages.flatMap(({ time, text }, index) => {
    const start = text.toLowerCase().indexOf(term);
    if (start < 0) return [];
    const end = start + term.length;
    const content = term ? esc(text.slice(0, start)) + "<mark>" + esc(text.slice(start, end)) +
      "</mark>" + esc(text.slice(end)) : esc(text);
    const attrs = `class="passage" data-id="${index}" ${active === index ? 'aria-current="true"' : ""}`;
    const label = time !== undefined ? `<span class="cue tabular">${formatTime(time)}</span>` : "";
    if (time === undefined || !canSeek) return [`<div ${attrs}>${label}<p>${content}</p></div>`];
    return [`<button type="button" ${attrs} data-action="cue" aria-label="Play from ${formatTime(time)}">
      ${label}<span>${content}</span></button>`];
  });
  const find = transcript ? `<label for="findText">Find a phrase</label><input type="search" id="findText" value="${esc(search)}">` : "";
  const count = term && lines.length
    ? `<p class="sub" aria-live="polite">${lines.length} matching ${lines.length === 1 ? "passage" : "passages"}</p>` : "";
  return edit + find + count + (readingStatus ? empty(readingStatus) : lines.join("") || empty("No matching passages."));
}

function segments(state: ScreenState, ep: Episode, duration: number) {
  const loaded = state.route.chapters ?? ep.embeddedChapters;
  return chapterSegments(loaded ?? (state.route.playerTab === "chapters" ? state.passages : []), duration);
}

function chapterLine(chapters: Segment[], time: number) {
  const index = chapterAt(chapters, time);
  return index < 0 ? "" : `Chapter ${index + 1} of ${chapters.length} · ${chapters[index]!.title}`;
}

function scrubber(state: ScreenState, ep: Episode, length: number) {
  const time = state.where();
  const chapters = segments(state, ep, length);
  // A publisher's first chapter can start after 0. Include the lead-in so
  // each visible segment starts at the same position as the range thumb.
  const intervals = chapters.length ? chapters.slice() : [{ start: 0, end: length, title: "" }];
  if (intervals[0]!.start > 0) intervals.unshift({ start: 0, end: intervals[0]!.start, title: "" });
  const track = intervals.map(({ start, end }) =>
    `<div class="segment" data-start="${start}" data-end="${end}" style="--value:${percent(end - start, length)}">${progress(time - start, end - start)}</div>`).join("");
  const scrub = length ? `<label class="seek"><span class="sr">Seek in episode</span>
    <span class="track" aria-hidden="true">${track}</span>
    <input id="scrub" type="range" min="0" max="${length}" value="${time}" step="1" ${state.player.actions.includes("seek") ? "" : "disabled"}>
  </label>` : "";
  return scrub + `<div class="times tabular"><span data-position>${formatTime(time)}</span>
    <span class="time-left">${length ? timeLeftLabel(length, time) : "Duration unavailable"}</span>
    </div><p class="chapter-line">${esc(chapterLine(chapters, time))}</p>`;
}

// The player reports confirmed times independently from screen transitions.
// Update the moving parts only, preserving slider focus and transcript search.
export function updatePlayback(root: HTMLElement, state: ScreenState) {
  const ep = state.current();
  if (!ep) return;
  const time = state.where();
  const length = state.player.duration || ep.duration || 0;
  for (const block of root.querySelectorAll<HTMLElement>(".top, .mini, .playing, .player")) {
    if (block.classList.contains("top") && block.dataset.id !== ep.id) continue;
    const label = block.querySelector(".time-left");
    if (label && length) label.textContent = timeLeftLabel(length, time);
    else if (label && !block.classList.contains("player")) label.textContent = formatTime(time);
    for (const bar of block.querySelectorAll<HTMLElement>(".progress")) {
      const start = Number(bar.parentElement?.dataset.start ?? 0);
      const end = Number(bar.parentElement?.dataset.end ?? length);
      bar.style.setProperty("--value", percent(time - start, end - start));
    }
  }
  const chapter = root.querySelector(".chapter-line");
  if (chapter) chapter.textContent = chapterLine(segments(state, ep, length), time);
  if (state.route.view === "player" || state.route.id === ep.id) {
    const active = activeLine(state.passages, time);
    const old = root.querySelector(".passage[aria-current]");
    const next = root.querySelector(`.passage[data-id="${active}"]`);
    if (old !== next) {
      old?.removeAttribute("aria-current");
      next?.setAttribute("aria-current", "true");
    }
  }
}

function transport({ player }: ScreenState) {
  const playing = player.status === "Playing";
  const seek = player.actions.includes("seek");
  const label = player.status === "Not started" ? "Try again" : playing ? "Pause" : "Resume";
  return `<div class="transport">
    ${button("rewind", "Back 15 seconds", { icon: "rewind", text: "15", style: "skip", disabled: !seek })}
    ${button("toggle", label, { icon: playing ? "pause" : "play", style: "primary heroControl" })}
    ${seek ? button("forward", "Forward 30 seconds", { icon: "forward", text: "30", style: "skip" }) : ""}
  </div>`;
}

function tools({ player }: ScreenState, pending: string) {
  const options = player.listening;
  const timer = options?.sleep;
  const sleep = !timer || timer === "off" ? "Sleep" : timer === "end" ? "End of episode" : timer + " min";
  const rate = options ? options.rate + "×" : "Speed";
  const bookmark = pending ? "Bookmark " + pending : "Bookmark";
  return `<div class="player-tools">
    ${button("controls", "Speed", { icon: "speed", text: rate })}
    ${button("controls", "Sleep", { icon: "sleep", text: sleep })}
    ${button("mark", pending ? bookmark : "Bookmark this moment", { icon: "mark", text: bookmark })}
  </div>`;
}

function playerStatus({ player }: ScreenState) {
  const { status, restoringPosition, connected } = player;
  const message = connected ? status : status === "Not started" ?
    "Playback didn’t start. Try again or choose another episode." :
    status === "Stopped" ? "Playback stopped. Resume to reconnect." : "Ready to resume";
  const restoring = restoringPosition === undefined ? "" :
    `<p class="sub">Saved position ${formatTime(restoringPosition)} · ${player.actions.includes("seek") ?
      "Waiting for seek confirmation." : "Waiting for the player to allow seeking."}</p>`;
  return `<p class="message playerState">${esc(message)}${status === "Awaiting player" ? " · Use Play on the shell player." : ""}</p>` + restoring;
}

function playerTabs(state: ScreenState, ep: Episode) {
  const items: [string, string][] = [];
  if (ep.chapters || ep.embeddedChapters?.length) items.push(["chapters", "Chapters"]);
  const saved = !!localTranscript(ep.id);
  if (ep.transcript || saved) items.push(["transcript", "Transcript"]);
  items.push(["details", "Details"]);
  const tab = state.route.playerTab ?? "details";
  const details = (ep.description ? `<p class="reading">${esc(ep.description)}</p>` : empty("No show notes available.")) +
    (!ep.transcript && !saved ? button("add-text", "Add transcript", { id: ep.id }) : "");
  return tabs("Episode", "player-tab", tab, items) +
    (tab === "details" ? details : readingPanel(state, tab, ep));
}

export function playerView(state: ScreenState) {
  const ep = state.current();
  if (!ep) return heading("Now playing", "", true) + empty("Choose an episode to start listening.");
  const { pendingMoment, duration } = state.player;
  const pending = pendingMoment === undefined ? "" : formatTime(pendingMoment);
  const close = button("back", "Close player", { icon: "down", style: "icon-button glass" });
  const share = shareRef(ep) ? button("share", pending ? "Share " + pending : "Share this moment",
    { icon: "share", style: "icon-button glass" }) : "";
  return `<section class="player">
    ${mast(ep.image, ep.show, close + share)}
    <h1>${esc(ep.title)}</h1>
    <div class="show-link">${button("open-show", ep.show, { id: ep.showId, style: "link" })}
      ${playerStatus(state)}</div>
    ${scrubber(state, ep, duration || ep.duration || 0)}
    ${transport(state)}
    ${tools(state, pending)}
    ${playerTabs(state, ep)}
    ${share ? "" : empty("Private listening. Bookmarks stay here. Public sharing is unavailable.")}
  </section>`;
}
