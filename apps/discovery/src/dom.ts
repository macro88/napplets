import { accessIconPath } from './access-icon.ts';
import type { Media, Publication } from './catalog.ts';
import type { ViewMedia } from './media.ts';

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

export function find<T extends HTMLElement = HTMLElement>(id: string): T {
  const result = document.getElementById(id);
  if (!result) throw new Error(`Missing catalog control ${id}`);
  return result as T;
}

const paths = {
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
  bookmark: 'M6 3h12v18l-6-4-6 4V3Z',
  search: 'M21 21l-4.4-4.4m1.4-5.1a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  back: 'M15 5l-7 7 7 7',
  close: 'm6 6 12 12M18 6 6 18',
  chevron: 'm9 5 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  filter: 'M4 5h16l-6 7v6l-4 2v-8L4 5Z',
  profile: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-6-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-9 8a7 7 0 0 1 12 0',
};

export function glyph(name: keyof typeof paths): SVGSVGElement {
  return outline(paths[name]);
}

export function accessGlyph(domain: string): SVGSVGElement {
  return outline(accessIconPath(domain));
}

function outline(pathData: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  path.setAttribute('d', pathData);
  svg.append(path);
  return svg;
}

export function button(label: string, className: string, action: (event: MouseEvent) => void): HTMLButtonElement {
  const result = node('button', className, label);
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

export function artwork(app: Publication, media: ViewMedia, large = false): HTMLElement {
  const frame = node('span', large ? 'app-icon app-icon-large' : 'app-icon');
  frame.setAttribute('aria-hidden', 'true');
  const tile = node('span', 'tile-pattern');
  const seed = app.publisher.slice(0, 6);
  for (let index = 0; index < 9; index++) {
    const bit = (parseInt(seed[index % seed.length]!, 16) >> (index % 4)) & 1;
    tile.append(node('i', bit ? 'lit' : ''));
  }
  frame.append(tile);
  if (app.icon) media.show(frame, app.icon, img => frame.replaceChildren(labelImage(img, '', 72, 72)));
  return frame;
}

function labelImage(result: HTMLImageElement, alt: string, width: number, height: number): HTMLImageElement {
  result.alt = alt;
  result.width = width;
  result.height = height;
  return result;
}

export function screenshot(anchor: HTMLElement, descriptor: Media | undefined, media: ViewMedia, decorate: boolean): void {
  if (!descriptor) return;
  media.show(anchor, descriptor, img => {
    const frame = node('figure', 'preview');
    frame.append(labelImage(img, decorate ? '' : descriptor.alt || '', 800, 300));
    anchor.replaceChildren(frame);
  });
}
