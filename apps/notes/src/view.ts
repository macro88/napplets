import type { NostrEvent } from '@napplet/sdk';
export function el<K extends keyof HTMLElementTagNameMap>(
  name: K,
  cls = '',
  text = '',
) {
  const n = document.createElement(name);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}
export function btn(label: string, action: () => void, cls = '') {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', () => {
    b.focus({ preventScroll: true });
    action();
  });
  return b;
}
const paths = {
  reply: 'M20 11a8 8 0 0 1-8 8H8l-5 3 1-6a8 8 0 1 1 16-5Z',
  repost:
    'm3 8 4-4 4 4 M7 4v10a3 3 0 0 0 3 3h2 M21 16l-4 4-4-4 M17 20V10a3 3 0 0 0-3-3h-2',
  heart:
    'M20.7 4.8a5.1 5.1 0 0 0-7.2 0L12 6.4l-1.5-1.6a5.1 5.1 0 0 0-7.2 7.2L12 21l8.7-9a5.1 5.1 0 0 0 0-7.2Z',
  bookmark: 'M5 3h14v18l-7-5-7 5Z',
};
export function glyph(which: keyof typeof paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[which]);
  svg.append(path);
  return svg;
}
export function iconButton(
  which: keyof typeof paths,
  label: string,
  action: () => void,
) {
  const b = btn('', action);
  b.dataset.action = which;
  b.setAttribute('aria-label', label);
  b.title = label;
  b.append(glyph(which));
  return b;
}
export function setBookmarkState(button: HTMLButtonElement, author: string, saved: boolean) {
  const label = (saved ? 'Remove bookmark from ' : 'Bookmark ') + author + '’s note';
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-pressed', String(saved));
  button.title = label;
}
export function state(message: string, action?: HTMLButtonElement) {
  const p = el('div', 'state', message);
  if (action) p.append(action);
  return p;
}
export function age(stamp: number) {
  const seconds = Math.max(0, Date.now() / 1000 - stamp);
  return seconds < 60
    ? 'now'
    : seconds < 3600
      ? Math.floor(seconds / 60) + 'm'
      : seconds < 86400
        ? Math.floor(seconds / 3600) + 'h'
        : new Date(stamp * 1000).toLocaleDateString();
}
export function media(e: NostrEvent) {
  const fields = e.tags.find(t => t[0] === 'imeta')?.slice(1) ?? [];
  const field = (key: string) => fields.find(x => x.startsWith(key + ' '))?.slice(key.length + 1);
  const url = field('url') ?? e.content.match(/https:\/\/[^\s<>]+\.(?:jpg|jpeg|webp|png|gif|avif|mp3|m4a|wav|ogg|mp4|webm|mov)(?:\?[^\s<>]*)?(?=\s|$)/i)?.[0];
  if (!url?.startsWith('https://')) return;
  const path = url.split(/[?#]/)[0]!;
  const mime = field('m') ?? '';
  const kind: 'audio' | 'video' | 'image' | undefined = mime.startsWith('audio/') || /\.(mp3|m4a|wav|ogg)$/i.test(path) ? 'audio' :
    mime.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(path) ? 'video' :
    mime.startsWith('image/') || /\.(jpg|jpeg|webp|png|gif|avif)$/i.test(path) ? 'image' : undefined;
  if (kind) return {url, kind, alt: field('alt') ?? e.tags.find(t => t[0] === 'alt')?.[1]};
}
export type Anchor = {
  id: string;
  offset: number;
  char: number;
  bodyOffset: number;
};
// At keyboard height the section scrolls so its header and content are both reachable.
export function scrollOwner(pane: HTMLElement) {
  return getComputedStyle(pane).overflowY === 'visible' ? pane.parentElement! : pane;
}
export function readingAnchor(scroller: HTMLElement): Anchor | undefined {
  const top = scrollOwner(scroller).getBoundingClientRect().top;
  const row = Array.from(
    scroller.querySelectorAll<HTMLElement>('[data-note]'),
  ).find((r) => r.getBoundingClientRect().bottom > top + 2);
  if (!row) return;
  const node = row.querySelector('.body')?.firstChild;
  let char = -1,
    bodyOffset = 0;
  if (node?.nodeType === Node.TEXT_NODE && node.textContent?.length) {
    const range = document.createRange();
    let lo = 0,
      hi = node.textContent.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      range.setStart(node, mid);
      range.setEnd(node, mid + 1);
      if (range.getBoundingClientRect().bottom <= top) lo = mid + 1;
      else hi = mid;
    }
    range.setStart(node, lo);
    range.setEnd(node, lo + 1);
    const rect = range.getBoundingClientRect();
    if (rect.top <= top + 2 && rect.bottom > top) {
      char = lo;
      bodyOffset = rect.top - top;
    }
  }
  return {
    id: row.dataset.note!,
    offset: row.getBoundingClientRect().top - top,
    char,
    bodyOffset,
  };
}
export function restore(scroller: HTMLElement, anchor?: Anchor) {
  if (!anchor) return false;
  const row = Array.from(
    scroller.querySelectorAll<HTMLElement>('[data-note]'),
  ).find((n) => n.dataset.note === anchor.id);
  if (!row) return false;
  const owner = scrollOwner(scroller);
  const top = owner.getBoundingClientRect().top;
  const text = row.querySelector('.body')?.firstChild;
  if (
    anchor.char >= 0 &&
    text?.nodeType === Node.TEXT_NODE &&
    (text.textContent?.length ?? 0) > anchor.char
  ) {
    const range = document.createRange();
    range.setStart(text, anchor.char);
    range.setEnd(text, anchor.char + 1);
    owner.scrollTop +=
      range.getBoundingClientRect().top - top - anchor.bodyOffset;
  } else
    owner.scrollTop += row.getBoundingClientRect().top - top - anchor.offset;
  return true;
}
