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
  play: "m8 5 11 7-11 7Z",
  pause: "M8 5v14m8-14v14",
  queue: "M3 6h18M3 12h13M3 18h8m5-3 5 3-5 3Z",
  home: "m3 11 9-8 9 8M5 10v11h14V10",
  library: "M4 4v16M9 4v16M14 4v16m3-15 4 15",
  back: "m15 4-8 8 8 8",
  next: "m9 5 7 7-7 7",
  add: "M12 4v16M4 12h16",
  mark: "M6 3h12v18l-6-4-6 4Z",
  share: "M5 12v8h14v-8M12 15V3m-5 5 5-5 5 5",
  clock: "M12 2a10 10 0 1 0 .01 0M12 6v6l4 2",
  rewind: "M4 4v6h6M4 10a9 9 0 1 1 .5 7",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  more: "M4 12h1m6 0h1m6 0h1",
  up: "m5 15 7-7 7 7",
  down: "m5 9 7 7 7-7",
  remove: "m5 5 14 14M19 5 5 19",
  rss: "M4 12a8 8 0 0 1 8 8M4 5a15 15 0 0 1 15 15M4 19h1",
  search: "M10 3a7 7 0 1 0 .01 0m5 12 6 6",
  headphones: "M4 14v-3a8 8 0 0 1 16 0v3m-16 0h4v6H4zm12 0h4v6h-4z",
};
export const icon = (key: string) =>
  `<svg class="glyph ${key === "play" ? "filled" : ""}" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key] ?? ""}"/></svg>`;
export function button(
  action: string,
  label: string,
  opts: {
    id?: string;
    icon?: string;
    text?: string;
    style?: string;
    disabled?: boolean;
  } = {},
) {
  return `<button type="button" data-action="${action}" data-id="${escape(opts.id ?? "")}" aria-label="${escape(label)}" class="${opts.style ?? ""}" ${opts.disabled ? "disabled" : ""}>${opts.icon ? icon(opts.icon) : ""}${escape(opts.text ?? (opts.icon ? "" : label))}</button>`;
}
export function cover(ep: Pick<Episode, "show" | "image">, large = false) {
  let n = 0;
  for (const c of ep.show) n = (n * 33 + c.charCodeAt(0)) >>> 0;
  return `<div aria-hidden="true" class="cover palette-${n % 4} ${large ? "large" : ""}" data-cover="${escape(ep.image ?? "")}"><span>${escape(
    ep.show
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase(),
  )}</span></div>`;
}
export function row(ep: Episode, trailing?: string, note?: string) {
  const detail = button("detail", "Open " + ep.title, {
    id: ep.id,
    style: "rowTitle",
    text: ep.title,
  });
  return `<div class="episodeRow">${cover(ep)}<div class="rowWords">${detail}<span class="sub">${escape(note ?? ep.show + (ep.duration ? " · " + durationLabel(ep.duration) : ""))}</span></div><div class="rowActions">${trailing ?? button("play", "Play " + ep.title, { icon: "play", style: "circle", id: ep.id })}</div></div>`;
}
export const heading = (label: string, extra = "", back = false) =>
  `<header>${back ? button("back", "Back", { icon: "back", style: "quiet" }) : ""}<h1>${escape(label)}</h1>${extra}</header>`;
export const empty = (msg: string) => `<p class="empty">${escape(msg)}</p>`;
export function mini(ep: Episode, status: string, t: number) {
  return `<div class="mini">${button("player", "Open player for " + ep.title, { text: ep.title, style: "rowTitle" })}<span class="time" data-position>${formatTime(t)}</span>${button("toggle", status === "Playing" ? "Pause" : status === "Not started" ? "Try again" : "Resume", { icon: status === "Playing" ? "pause" : "play", style: "circle" })}</div>`;
}

// Parse in a detached template. Only Podcast's inert display elements and
// control attributes can be mounted. Artwork enters separately through RESOURCE.
const displayElements = new Set(
  "search article aside button div h1 h2 h3 header input textarea label mark nav p path progress section span strong svg".split(
    " ",
  ),
);
const displayAttributes = new Set(
  "placeholder enterkeyhint aria-describedby rows spellcheck autocorrect autocapitalize readonly aria-current aria-hidden aria-label aria-live maxlength autocomplete checked class d data-action data-cover data-id data-main data-position data-route disabled for id max min required step type value viewBox".split(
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
      element.getAttributeNames().some((name) => !displayAttributes.has(name))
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
