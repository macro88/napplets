import { Chat } from './chat.ts';
import { type Room } from './host.ts';

const shapes: Record<string, string> = {
  plus: 'M12 5v14M5 12h14',
  search: 'M15.5 15.5l4.5 4.5M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0',
  back: 'm14 5-7 7 7 7',
  info: 'M12 10.8v5M12 7.8v.3M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  send: 'M12 18V5m-6.5 6.5L12 5l6.5 6.5',
  close: 'm6 6 12 12M18 6 6 18',
};
export function icon(key: string) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', shapes[key]!);
  svg.append(path);
  return svg;
}
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
export function action(text: string, fn: () => void, glyph?: string) {
  const button = el('button', glyph ? 'icon' : 'action', glyph ? '' : text);
  button.type = 'button';
  button.setAttribute('aria-label', text);
  if (glyph) {
    button.title = text;
    button.append(icon(glyph));
  }
  button.onclick = fn;
  return button;
}
function hue(key: string) {
  let n = 0;
  for (const c of key) n = (31 * n + c.charCodeAt(0)) >>> 0;
  return n % 6;
}
export function badge(room: Room) {
  const badge = el('span', 'room-art art-' + hue(room.name));
  badge.setAttribute('aria-hidden', 'true');
  badge.append(el('i', 'sun'), el('i', 'ridge'), el('i', 'shore'));
  return badge;
}
export function presence(room: Room) {
  const node = el(
    'span',
    'presence' + (room.reachable ? ' live' : ''),
    room.reachable ? room.reachable + ' reachable' : 'None reachable',
  );
  return node;
}
export const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
export const moment = (t: number) => new Date(t * 1000);
export function dayLabel(t: number) {
  const d = moment(t);
  return d.toDateString() === new Date().toDateString() ? 'Today' : date.format(d);
}
function when(t: number) {
  return dayLabel(t) === 'Today' ? clock.format(moment(t)) : date.format(moment(t));
}
export function rowFor(chat: Chat, room: Room, open: () => void) {
  const messages = chat.messages(room.id);
  const last = messages.at(-1);
  const button = action(room.name, open);
  button.className = 'room-row';
  button.dataset.room = room.id;
  if (chat.selected === room.id) button.setAttribute('aria-current', 'true');
  const body = el('span', 'room-lines');
  const heading = el('span', 'row-title');
  heading.append(el('strong', '', room.name));
  if (last) heading.append(el('time', '', when(last.time)));
  body.append(
    heading,
    el(
      'span',
      'preview',
      last
        ? (last.author === chat.author ? 'You' : last.name) + ': ' + last.text
        : 'No messages yet',
    ),
    presence(room),
  );
  button.removeAttribute('aria-label');
  button.replaceChildren(badge(room), body);
  return button;
}
