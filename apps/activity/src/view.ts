import type { NostrEvent } from '@napplet/sdk';
import { kindLabel, tag, type Row } from './model.js';
import type { Data } from './data.js';

export function el<K extends keyof HTMLElementTagNameMap>(
  name: K,
  cls = '',
  text = '',
) {
  const node = document.createElement(name);
  node.className = cls;
  if (text) node.textContent = text;
  return node;
}
export function button(text: string, click: () => void, cls = '') {
  const node = el('button', cls, text);
  node.type = 'button';
  node.onclick = click;
  return node;
}
export function join(...children: (Node | string)[]) {
  const n = el('div', 'grow');
  n.append(...children);
  return n;
}
export function select(text: string, cls = '') {
  const n = el('p', cls, text);
  n.dataset.nappletSelect = 'text';
  return n;
}
const paths = {
  reply: 'M10 5 3 11l7 6v-4c5 0 8 1 11 6 0-7-4-10-11-10Z',
  open: 'M10 5H5v14h14v-5 M13 3h8v8 M21 3 10 14',
  heart: 'M12 21C-6 9 6-2 12 6 18-2 30 9 12 21Z',
  repost: 'M3 11V6h16l-3-3m3 3-3 3M21 13v5H5l3 3m-3-3 3-3',
};
export function icon(name: keyof typeof paths) {
  const ns = 'http://www.w3.org/2000/svg',
    s = document.createElementNS(ns, 'svg'),
    p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', paths[name]);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', 'currentColor');
  p.setAttribute('stroke-width', '1.8');
  p.setAttribute('stroke-linejoin', 'round');
  s.append(p);
  return s;
}
export function when(ts: number) {
  const age = Math.max(0, Math.floor(Date.now() / 1000) - ts);
  const n = el(
    'time',
    '',
    age < 60
      ? 'now'
      : age < 3600
        ? Math.floor(age / 60) + 'm'
        : age < 86400
          ? Math.floor(age / 3600) + 'h'
          : new Date(ts * 1000).toLocaleDateString(),
  );
  n.dateTime = new Date(ts * 1000).toISOString();
  n.title = new Date(ts * 1000).toLocaleString();
  return n;
}
export class View {
  constructor(private data: Data) {}
  photo(actor: string, url?: string, large = false) {
    const p = el(
      'span',
      large ? 'banner' : 'pic',
      large
        ? ''
        : this.data
            .name(actor)
            .split(' ')
            .slice(0, 2)
            .map((w) => w[0])
            .join(''),
    );
    p.setAttribute('aria-hidden', 'true');
    if (url) {
      const img = el('img');
      img.hidden = true;
      img.alt = '';
      img.dataset.imageAuthor = actor;
      p.append(img);
      img.onerror = () => {
        if (large) p.hidden = true;
        else img.hidden = true;
      };
      if (large) {
        p.hidden = true;
        img.onload = () => (p.hidden = false);
      }
      void this.data.paint(url, img, actor);
    }
    return p;
  }
  avatar(actor: string) {
    return this.photo(actor, this.data.profiles.get(actor)?.picture);
  }
  source(e: NostrEvent, mode: 'compact' | 'full' | 'short') {
    const title =
      tag(e, 'title') || e.content.split('\n')[0].slice(0, 150) || kindLabel(e);
    const url = tag(e, 'image') || tag(e, 'thumb');
    const label =
      (e.pubkey === this.data.me ? 'Your' : this.data.name(e.pubkey) + '’s') +
      ' ' +
      kindLabel(e);
    if (mode === 'short') return el('div', 'ref', title);
    if (mode === 'full') {
      const c = el('div', 'context');
      if (url) c.append(this.photo(e.pubkey, url, true));
      if (e.kind !== 1111 && e.kind !== 1) c.append(el('h2', '', title));
      c.append(el('small', '', label + ' · '), when(e.created_at));
      if (e.kind === 1111 || e.kind === 1) c.append(select(e.content));
      return c;
    }
    const n = el('div', 'source');
    if (url) n.append(this.photo(e.pubkey, url));
    n.append(join(el('small', '', label), el('b', '', title)));
    return n;
  }
  updateMediaPolicy(root: HTMLElement) {
    for (const image of root.querySelectorAll<HTMLElement>('[data-image-author]')) {
      if (!this.data.mayPaint(image.dataset.imageAuthor!)) image.remove();
    }
  }
  updateNames(root: HTMLElement) {
    for (const label of root.querySelectorAll<HTMLElement>('[data-actor-name]')) {
      const name = this.data.name(label.dataset.actorName!);
      if (label.textContent !== name) label.textContent = name;
    }
  }
  by(r: Row, unread: boolean) {
    const h = el('div', 'by'),
      line = el('div', 'line');
    const actor = el('strong', '', this.data.name(r.actor));
    actor.title = r.actor;
    actor.dataset.actorName = r.actor;
    line.append(actor);
    if (unread) line.append(el('span', 'new', 'New'));
    line.append(when(r.time));
    h.append(
      this.avatar(r.actor),
      join(
        line,
        el(
          'small',
          '',
          r.reason + (r.indirect ? ' ' + this.data.name(r.indirect) : ''),
        ),
      ),
    );
    return h;
  }
}
