import type { EventTemplate, NostrEvent, Theme } from '@napplet/sdk';

export interface Room {
  id: string;
  address: string;
  name: string;
  reachable: number;
  offer?: object;
}
export interface Neighbor {
  list(): Promise<Room[]>;
  info(): Promise<{ features: string[] }>;
  create(request: { name: string; autoAccept: boolean }): Promise<Room>;
  invite(id: string): Promise<{ status: string }>;
  onEvent(callback: () => void): { close(): void };
}
type Services = Pick<typeof import('@napplet/sdk'), 'identity' | 'storage' | 'outbox'>;
export type Host = Services & {
  neighbor: Neighbor;
  theme?: { get(): Promise<Theme>; onChanged(cb: (theme: Theme) => void): { close(): void } };
};
export function injected(): Partial<Host> | undefined {
  return (window as Window & { napplet?: Partial<Host> }).napplet;
}
export const topic = 'room-chat';
export const filter = { kinds: [1], '#t': [topic], limit: 60 };
export const keyPattern = /^[a-f0-9]{64}$/;
export function usable(room: Room): boolean {
  return (
    typeof room?.id === 'string' &&
    !!room.id &&
    typeof room.name === 'string' &&
    typeof room.address === 'string' &&
    /^neighborhood:\/\/[^\s/?#]+$/.test(room.address) &&
    Number.isInteger(room.reachable) &&
    room.reachable >= 0
  );
}
export function cleanName(value: unknown): string {
  return typeof value === 'string'
    ? value
        .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, 64)
    : '';
}
export type Delivery = 'waiting' | 'sending' | 'unknown' | 'held' | 'sent';
export interface LocalMessage {
  token: string;
  author: string;
  roomId: string;
  event: EventTemplate;
  status: Delivery;
}
export function tokenOf(event: EventTemplate): string | undefined {
  return event.tags.find((t) => t[0] === 't' && /^msg-[a-f0-9]{32}$/.test(t[1] ?? ''))?.[1];
}
export function makeMessage(
  author: string,
  roomId: string,
  content: string,
  name: string,
): LocalMessage {
  if (!content.trim() || new TextEncoder().encode(content).length > 4096)
    throw Error('Write a message of up to 4 KB.');
  const random = crypto.getRandomValues(new Uint8Array(16));
  const token = 'msg-' + Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('');
  const tags = [
    ['t', topic],
    ['t', token],
  ];
  if (name) tags.push(['n', name]);
  return {
    token,
    author,
    roomId,
    status: 'waiting',
    event: { kind: 1, created_at: Math.floor(Date.now() / 1000), tags, content },
  };
}
export function isChat(event: EventTemplate): boolean {
  return (
    !!event &&
    event.kind === 1 &&
    Number.isSafeInteger(event.created_at) &&
    event.created_at >= 0 &&
    event.created_at <= 8640000000000 &&
    Array.isArray(event.tags) &&
    event.tags.every(Array.isArray) &&
    event.tags.some((t) => t[0] === 't' && t[1] === topic) &&
    typeof event.content === 'string' &&
    !!event.content.trim() &&
    new TextEncoder().encode(event.content).length <= 4096
  );
}
export function restore(
  raw: string | null,
  owner: string,
  token: string,
): LocalMessage | undefined {
  if (!raw) return;
  const m = JSON.parse(raw) as LocalMessage;
  if (
    m?.author !== owner ||
    !m.roomId ||
    m.token !== token ||
    !isChat(m.event) ||
    tokenOf(m.event) !== token ||
    !['waiting', 'held', 'unknown', 'sending', 'sent'].includes(m.status)
  )
    return;
  if (m.status === 'sending') m.status = 'unknown';
  return m;
}
export function readable(event: NostrEvent): boolean {
  return isChat(event) && keyPattern.test(event.pubkey) && keyPattern.test(event.id);
}
export interface Bubble {
  id: string;
  author: string;
  name: string;
  text: string;
  time: number;
  status?: Delivery;
  token?: string;
}
export function bubble(event: EventTemplate, author: string, id: string): Bubble {
  const token = tokenOf(event);
  return {
    id: token ? author + ':' + token : id,
    token,
    author,
    name:
      cleanName(event.tags.find((t) => t[0] === 'n')?.[1]) ||
      author.slice(0, 6) + '…' + author.slice(-4),
    text: event.content,
    time: event.created_at,
  };
}
