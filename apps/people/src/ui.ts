import { iconPaths, type IconName } from '@napplets/family-kit/icons';
import { resource } from '@napplet/sdk';
import { runtimeHasDomain as has } from './domain-availability.js';
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const n = document.createElement(tag);
  n.className = cls;
  if (text) n.textContent = text;
  return n;
}
export function icon(name: IconName) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', iconPaths[name]);
  svg.append(path);
  return svg;
}
export function box(cls: string, ...items: (Node | string)[]) {
  const d = el('div', cls);
  d.append(...items);
  return d;
}
export const h = (text: string) => el('h2', 'screen-title', text);
export const hint = (text: string) => el('p', 'hint', text);
export function label(text: string, input: HTMLElement) {
  const l = el('label', '', text);
  l.append(input);
  return l;
}
export function input(name: string, value = '', type = 'text') {
  const i = el('input');
  i.type = type;
  i.setAttribute('aria-label', name);
  i.placeholder = name;
  i.value = value;
  i.autocomplete = 'off';
  i.maxLength = 320;
  return i;
}
export const bar = (...nodes: Node[]) => box('bar', ...nodes);
export const actions = (...nodes: Node[]) => box('actions', ...nodes);
export type Action = () => unknown;
export function message(text: string) {
  document.querySelector('#notice')!.textContent = text;
}
export function explain(e: unknown) {
  return e instanceof Error && e.name === 'PeopleError'
    ? e.message
    : 'Could not complete this action. Try again.';
}
export function problem(text: string) {
  const e = new Error(text);
  e.name = 'PeopleError';
  return e;
}
export function button(text: string, fn: Action, cls = '', aria = '') {
  const b = el('button', cls === 'outline' ? 'secondary' : cls, text);
  if (cls === 'plus') {
    b.classList.add('icon-button');
    b.replaceChildren(icon('plus'));
  }
  if (cls === 'back') {
    b.replaceChildren(icon('back'), text.replace(/^← /, ''));
    b.setAttribute('aria-label', text);
  }
  if (cls === 'text' || cls === 'back') b.classList.add('link');
  b.type = 'button';
  if (aria) b.setAttribute('aria-label', aria);
  b.onclick = async () => {
    if (b.disabled) return;
    message('');
    try {
      const result = fn();
      if (result instanceof Promise) {
        b.disabled = true;
        await result;
      }
    } catch (e) {
      if (b.isConnected) message(explain(e));
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
export function row(text: string, fn: Action, detail = '') {
  const b = button('', fn, 'row');
  const arrow = el('span', 'arrow', '›');
  arrow.setAttribute('aria-hidden', 'true');
  b.append(box('grow', el('strong', '', text), el('small', '', detail)), arrow);
  return b;
}
export function copyField(name: string, value: string) {
  const i = input(name, value);
  i.readOnly = true;
  i.onfocus = () => i.select();
  return label(name, i);
}
export class Media {
  private cache = new Map<string, string>();
  private jobs = new Map<string, Promise<string>>();
  private stop = new AbortController();
  private observer = new IntersectionObserver((entries) => {
    for (const entry of entries)
      if (entry.isIntersecting) {
        this.observer.unobserve(entry.target);
        const img = entry.target as HTMLImageElement;
        void this.load(img);
      }
  });
  picture(url: string | undefined, alt: string, cls = 'avatar') {
    const wrap = box(cls, Array.from(alt)[0]?.toUpperCase() ?? '');
    if (cls === 'avatar') wrap.classList.add('mini-avatar');
    if (url && has('resource') && /^(https:\/\/|blossom:)/i.test(url)) {
      const img = el('img');
      img.alt = '';
      img.dataset.url = url;
      img.hidden = true;
      img.onload = () => {
        img.hidden = false;
      };
      img.onerror = () => {
        img.remove();
      };
      wrap.append(img);
      this.observer.observe(img);
    } else if (!alt && !wrap.classList.contains('banner')) wrap.hidden = true;
    return wrap;
  }
  reset() {
    this.observer.disconnect();
  }
  private async load(img: HTMLImageElement) {
    const key = img.dataset.url!;
    const saved = this.cache.get(key);
    if (saved) {
      img.src = saved;
      return;
    }
    const signal = this.stop.signal;
    if (!this.jobs.has(key)) {
      const task = resource
        .bytes(key, { signal })
        .then((bytes) => {
          if (signal.aborted || !/^image\/(png|jpeg|webp|gif|avif)$/.test(bytes.type)) return '';
          if (this.cache.size >= 96) {
            const first = this.cache.keys().next().value!;
            URL.revokeObjectURL(this.cache.get(first)!);
            this.cache.delete(first);
          }
          const url = URL.createObjectURL(bytes);
          this.cache.set(key, url);
          return url;
        })
        .catch(() => '')
        .finally(() => this.jobs.delete(key));
      this.jobs.set(key, task);
    }
    const url = await this.jobs.get(key);
    if (url && img.isConnected) img.src = url;
    else if (img.parentElement && !img.parentElement.textContent &&
      !img.parentElement.classList.contains('banner')) img.parentElement.hidden = true;
  }
  close() {
    this.stop.abort();
    this.reset();
    for (const url of this.cache.values()) URL.revokeObjectURL(url);
    this.cache.clear();
  }
}
