import { isKey, short } from './model.js';
import type { Session } from './session.js';
import { box, button, el } from './ui.js';

export type Place = { key: string; offset: number };
export function validPlace(place?: Place) {
  return place && isKey(place.key) && Number.isFinite(place.offset) ? place : undefined;
}

function visible(row: Element, viewport: DOMRect) {
  const bounds = row.getBoundingClientRect();
  return bounds.bottom > viewport.top && bounds.top < viewport.bottom;
}

export function capturePlace(body: HTMLElement, remaining?: Set<string>): Place | undefined {
  const viewport = body.getBoundingClientRect();
  for (const row of body.querySelectorAll<HTMLElement>('.person[data-focus]')) {
    const key = row.dataset.focus!;
    if (isKey(key) && (!remaining || remaining.has(key)) && visible(row, viewport))
      return { key, offset: row.getBoundingClientRect().top - viewport.top };
  }
}

export function restorePlace(body: HTMLElement, place: Place | undefined, top: number) {
  const row = place && body.querySelector<HTMLElement>('.person[data-focus="' + place.key + '"]');
  if (row && place)
    body.scrollTop += row.getBoundingClientRect().top - body.getBoundingClientRect().top - place.offset;
  else body.scrollTop = top;
}

export function keepPlace(body: HTMLElement, change: () => void) {
  const top = body.scrollTop;
  const place = capturePlace(body);
  change();
  restorePlace(body, place, top);
}

type Options = {
  control?: (k: string) => HTMLElement;
  detail?: (k: string) => string;
  picks?: Set<string>;
  namesChanged?: () => void;
  localSearch?: boolean;
};

function renderRow(s: Session, key: string, options: Options) {
  const previous = s.api.people.get(key);
  const person = s.line(key, options.detail?.(key), options.picks);
  const control = options.control?.(key);
  if (!control) person.append(el('span', 'arrow', '›'));
  const item = box('item', person, ...(control ? [control] : []));
  function update() {
    if (s.api.people.get(key) === previous) return;
    const fresh = s.line(key, options.detail?.(key), options.picks);
    if (!control) fresh.append(el('span', 'arrow', '›'));
    person.replaceChildren(...fresh.childNodes);
    person.setAttribute('aria-label', fresh.getAttribute('aria-label')!);
    if (control?.classList.contains('pick')) {
      const verb = control.hasAttribute('data-select') ? 'Select ' : 'Include ';
      control.setAttribute('aria-label', verb + s.api.name(key) + ' ' + short(key));
    }
  }
  return { item, key, update };
}

async function enrich(s: Session, rows: ReturnType<typeof renderRow>[], changed?: () => void) {
  const body = rows[0]?.item.closest('.content');
  if (!body?.isConnected || !s.active) return;
  const viewport = body.getBoundingClientRect();
  const first = rows.filter(({ item }) => visible(item, viewport));
  const later = rows.filter((row) => !first.includes(row));
  for (const group of [first, later]) {
    if (!group.length) continue;
    await s.api.profiles(group.map(({ key }) => key));
    if (!body.isConnected || !rows[0]?.item.isConnected || !s.active) return;
    for (const row of group) row.update();
    changed?.();
  }
}

export function directory(s: Session, keys: string[], anchor: string | undefined, options: Options) {
  const list = box('list');
  // Restore a bounded window even if a new edition moved a saved key thousands of places.
  const index = anchor ? keys.indexOf(anchor) : -1;
  const page = Math.max(0, Math.floor(index / 32));
  let start = Math.max(0, page - 1) * 32;
  let end = start;
  const earlier = button('Show earlier', () => {
    const body = list.closest<HTMLElement>('.content')!;
    keepPlace(body, () => append(Math.max(0, start - 32), start, true, true));
  }, 'outline');
  const more = button('Show more', () => append(end, end + 32, false, true), 'outline');
  function append(from: number, to: number, prepend = false, explicit = false) {
    const rows = keys.slice(from, to).map((key) => renderRow(s, key, options));
    const items = rows.map(({ item }) => item);
    if (prepend) {
      list.prepend(...items);
      start = from;
    } else {
      list.append(...items);
      end = from + rows.length;
    }
    earlier.hidden = start === 0;
    more.hidden = end >= keys.length;
    if (!options.localSearch || explicit)
      requestAnimationFrame(() => void enrich(s, rows, options.namesChanged).catch(() => {}));
  }
  append(start, (page + (index >= 0 ? 2 : 1)) * 32);
  return box('results', earlier, list, more);
}
