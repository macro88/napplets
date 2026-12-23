import { iconMarkup, iconPaths, type IconName } from "@napplets/family-kit/icons";
import { timeLeftLabel } from "./home.ts";
import type { Episode } from "./catalog.ts";
import { durationLabel, formatTime } from "./catalog.ts";
export function escape(value: unknown) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
const paths: Record<string, string> = {
  queue: "M3 6h18M3 12h13M3 18h8m5-3 5 3-5 3Z",
  home: "m3 11 9-8 9 8M5 10v11h14V10",
  library: "M4 4v16M9 4v16M14 4v16m3-15 4 15",
  next: "m9 5 7 7-7 7",
  mark: "M6 3h12v18l-6-4-6 4Z",
  clock: "M12 2a10 10 0 1 0 .01 0M12 6v6l4 2",
  forward: "M20 4v6h-6m6 0a9 9 0 1 0-.5 7",
  return: "M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2",
  speed: "M3 17a10 10 0 1 1 18 0M12 13l5-5M3 17h18",
  sleep: "M12 2a10 10 0 1 0 10 10A9 9 0 0 1 12 2Z",
  rewind: "M4 4v6h6M4 10a9 9 0 1 1 .5 7",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  more: "M4 12h1m6 0h1m6 0h1",
  up: "m5 15 7-7 7 7",
  down: "m5 9 7 7 7-7",
  rss: "M4 12a8 8 0 0 1 8 8M4 5a15 15 0 0 1 15 15M4 19h1",
  headphones: "M4 14v-3a8 8 0 0 1 16 0v3m-16 0h4v6H4zm12 0h4v6h-4z",
};
export function icon(key: string) {
  const name = key === "add" ? "plus" : key === "remove" ? "close" : key;
  if (Object.hasOwn(iconPaths, name)) return iconMarkup(name as IconName);
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key] ?? ""}"/></svg>`;
}
export function button(
  action: string,
  label: string,
  opts: {
    id?: string;
    icon?: string;
    text?: string;
    style?: string;
    disabled?: boolean;
    pressed?: boolean;
  } = {},
) {
  return `<button type="button" data-action="${action}" data-id="${escape(opts.id ?? "")}" aria-label="${escape(label)}" class="${opts.style || "secondary"}" ${opts.pressed === undefined ? "" : `aria-pressed="${opts.pressed}"`} ${opts.disabled ? "disabled" : ""}>${opts.icon ? icon(opts.icon) : ""}${escape(opts.text ?? (opts.icon ? "" : label))}</button>`;
}
export function cover(ep: Pick<Episode, "show" | "image">, large = false) {
  const initial = Array.from(ep.show.trim())[0]?.toUpperCase() ?? "";
  return `<div aria-hidden="true" class="cover art no-art${large ? " large" : ""}" data-cover="${escape(ep.image)}"><span>${escape(initial)}</span></div>`;
}
export function row(ep: Episode, trailing?: string, note?: string, finished = false) {
  const detail = button("detail", "Open " + ep.title, {
    id: ep.id,
    style: "row-title rowTitle",
    text: ep.title,
  });
  return `<div class="row episodeRow">${cover(ep)}<div class="row-words rowWords">${detail}<span class="meta sub">${finished ? "Played · " : ""}${escape(note ?? ep.show + (ep.duration ? " · " + durationLabel(ep.duration) : ""))}</span></div><div class="rowActions">${trailing ?? button("play", "Play " + ep.title, { icon: "play", style: "icon-button", id: ep.id })}</div></div>`;
}
export const heading = (label: string, extra = "", back = false) =>
  `<header class="toolbar">${back ? button("back", "Back", { icon: "back", style: "icon-button" }) : ""}<h1 class="screen-title">${escape(label)}</h1>${extra}</header>`;
export const empty = (msg: string) => `<p class="empty message">${escape(msg)}</p>`;
export function percent(position: number, duration: number) {
  return (duration && Number.isFinite(position / duration)
    ? Math.max(0, Math.min(100, 100 * position / duration)) : 0).toFixed(3) + "%";
}

export function progress(position: number, duration?: number) {
  return duration ? `<div class="progress" style="--value:${percent(position, duration)}"></div>` : "";
}

export function mini(ep: Episode, status: string, t: number, hidden = false) {
  const time = ep.duration ? timeLeftLabel(ep.duration, t) : formatTime(t);
  return `<div class="mini" ${hidden ? "hidden" : ""}>${progress(t,ep.duration)}
    ${cover(ep)}<div class="row-words rowWords">
    ${button("player", "Open player for " + ep.title, { text: ep.title, style: "row-title rowTitle" })}
    <span class="meta sub"><span class="time-left tabular">${time}</span> · ${escape(ep.show)}</span></div>
    ${button("toggle", status === "Playing" ? "Pause" : status === "Not started" ? "Try again" : "Resume", { icon: status === "Playing" ? "pause" : "play", style: "icon-button" })}</div>`;
}
// Parse in a detached template. Only Podcast's inert display elements and
// control attributes can be mounted. Artwork enters separately through RESOURCE.
const displayElements = new Set(
  "search article aside button div h1 h2 h3 header input textarea label mark nav p path progress section span strong svg".split(
    " ",
  ),
);
const displayAttributes = new Set(
  "hidden data-start data-end aria-pressed placeholder enterkeyhint aria-describedby rows spellcheck autocorrect autocapitalize readonly aria-current aria-hidden aria-label aria-live maxlength autocomplete checked class d data-action data-cover data-id data-main data-position data-route disabled for id max min required step type value viewBox".split(
    " ",
  ),
);
export function mountView(target: HTMLElement, markup: string) {
  const doc = new DOMParser().parseFromString(
    "<template>" + markup + "</template>",
    "text/html",
  );
  const fragment = doc.querySelector("template")!.content;
  for (const element of fragment.querySelectorAll("*")) {
    if (
      !displayElements.has(element.localName) ||
      element.getAttributeNames().some((name) =>
        name === "style"
          ? !/^--value:\d{1,3}(?:\.\d+)?%$/.test(element.getAttribute(name)!)
          : !displayAttributes.has(name))
    ) {
      throw Error("Podcast could not display this view.");
    }
  }
  // A row may appear twice (for example, in search and the queue).
  fragment.querySelectorAll(".rowWords").forEach((row, index) => {
    const description = row.querySelector(".sub");
    if (!description) return;
    description.id = "episode-note-" + index;
    row.querySelector("button")?.setAttribute("aria-describedby", description.id);
  });
  const route = target.querySelector<HTMLElement>("[data-main]")?.dataset.route;
  if (route && route === fragment.querySelector<HTMLElement>("[data-main]")?.dataset.route)
    updateChildren(target, fragment);
  else target.replaceChildren(fragment);
}

// Keep typing, selection and screen-reader focus on the same actual controls
// through progress updates. Only previously validated display nodes enter here.
function updateChildren(parent: Element, incoming: Element | DocumentFragment) {
  const children = Array.from(incoming.childNodes);
  for (const [index, next] of children.entries()) {
    const old = parent.childNodes[index];
    if (!old) {
      parent.append(next);
    } else if (old.nodeType === Node.TEXT_NODE && next.nodeType === Node.TEXT_NODE) {
      if (old.nodeValue !== next.nodeValue) old.nodeValue = next.nodeValue;
    } else if (old instanceof Element && next.nodeType === Node.ELEMENT_NODE &&
      old.localName === (next as Element).localName &&
      ["id", "data-id", "data-action", "data-cover"].every(key =>
        old.getAttribute(key) === (next as Element).getAttribute(key))) {
      const fresh = next as Element;
      if (old.hasAttribute("data-cover") && old.querySelector("img")) {
        old.setAttribute("class", fresh.getAttribute("class") ?? "");
        const label = old.querySelector("span");
        if (label && label.textContent !== fresh.textContent) label.textContent = fresh.textContent;
        continue;
      }
      for (const attr of old.getAttributeNames())
        if (!fresh.hasAttribute(attr) && attr !== "tabindex") old.removeAttribute(attr);
      for (const attr of fresh.attributes)
        if (old.getAttribute(attr.name) !== attr.value) old.setAttribute(attr.name, attr.value);
      if (old instanceof HTMLTextAreaElement) continue;
      if (old instanceof HTMLInputElement) {
        if (old.type === "checkbox") old.checked = fresh.hasAttribute("checked");
        if (old.type === "range" && old !== document.activeElement)
          old.value = fresh.getAttribute("value") ?? "0";
      } else updateChildren(old, fresh);
    } else old.replaceWith(next);
  }
  while (parent.childNodes.length > children.length) parent.lastChild!.remove();
}
