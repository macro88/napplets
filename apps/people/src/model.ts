import type { NostrEvent } from '@napplet/sdk';
export const isKey = (s: string) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
export const short = (s: string) => s.slice(0, 8) + '…' + s.slice(-6);
export const unique = (xs: string[]) => [...new Set(xs)];
export const tag = (e: NostrEvent, t: string) => e.tags.find((row) => row[0] === t)?.[1] ?? '';
export const members = (e: NostrEvent) =>
  unique(e.tags.flatMap(([t, k]) => (t === 'p' && k && isKey(k) ? [k] : [])));
export const address = (e: NostrEvent) => [e.kind, e.pubkey, tag(e, 'd')].join(':');
export const title = (e: NostrEvent) =>
  tag(e, 'title') || tag(e, 'name') || tag(e, 'd') || 'Untitled';
export const newest = (a: NostrEvent, b: NostrEvent) =>
  b.created_at - a.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export function winners(events: NostrEvent[], key = (e: NostrEvent) => e.pubkey) {
  const result = new Map<string, NostrEvent>();
  for (const e of [...events].sort(newest)) if (!result.has(key(e))) result.set(key(e), e);
  return result;
}
export function difference(left: string[], right: string[]) {
  const others = new Set(right);
  return left.filter((k) => !others.has(k));
}
export function* chunks<T>(items: T[], n = 32) {
  for (let i = 0; i < items.length; i += n) yield items.slice(i, i + n);
}
export function profile(e: NostrEvent) {
  try {
    const data = JSON.parse(e.content);
    const read = (name: string) =>
      typeof data?.[name] === 'string' ? (data[name].trim() as string) : '';
    return {
      name: read('display_name') || read('name') || short(e.pubkey),
      handle: read('name'),
      id: read('nip05'),
      about: read('about'),
      site: read('website'),
      picture: read('picture'),
      banner: read('banner'),
    };
  } catch {
    return undefined;
  }
}
export type Profile = NonNullable<ReturnType<typeof profile>>;
export const fields = {
  nickname: 'Nickname',
  notes: 'Personal notes',
  phone: 'Phone',
  email: 'Email',
  handle: 'Messaging handles',
  place: 'City or country',
  met: 'Date met',
};
export type Contact = Partial<Record<keyof typeof fields, string>> & { favourite?: boolean };
export type Group = { name: string; keys: string[] };
export type Subscription = Group & { edition: string; owner: string; d: string };
export type Local = {
  contacts: Record<string, Contact>;
  groups: Record<string, Group>;
  packs: Record<string, Subscription>;
};
export type Snapshot = {
  id: string;
  time: number;
  keys: string[];
  pin?: boolean;
  created?: number;
};
export type Tab = 'Following' | 'Discover' | 'Groups';
export function retain(history: Snapshot[], now: number) {
  const month = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth();
  const months = new Set<number>();
  return history.filter((row, i) => {
    const m = month(new Date(row.time)),
      monthly = month(new Date(now)) - m < 12 && !months.has(m);
    months.add(m);
    return !i || row.pin || monthly || now - row.time < 30 * 86400000;
  });
}
// Keep a dictionary and differences from the previous snapshot. Only for comparison.
export function encodeHistory(history: Snapshot[]) {
  const dictionary = new Map<string, number>();
  function index(k: string) {
    if (!dictionary.has(k)) dictionary.set(k, dictionary.size);
    return dictionary.get(k)!;
  }
  let previous: string[] = [];
  const rows = history.map(({ keys, ...stamp }, position) => {
    const row = {
      ...stamp,
      add: position ? difference(keys, previous).map(index) : keys.map(index).length,
      drop: difference(previous, keys).map(index),
    };
    previous = keys;
    return row;
  });
  const keys = [...dictionary.keys()]
    .map((k) => btoa(k.replace(/../g, (p) => String.fromCharCode(parseInt(p, 16)))).slice(0, 43))
    .join('');
  return JSON.stringify({ keys, rows });
}
export function decodeHistory(raw: string): Snapshot[] {
  const data = JSON.parse(raw) as {
    keys: string;
    rows: (Omit<Snapshot, 'keys'> & { add: number[] | number; drop: number[] })[];
  };
  if (data.keys.length % 43) throw Error('Invalid history');
  const keys = (data.keys.match(/.{43}/g) ?? []).map((part) =>
    Array.from(atob(part + '='), (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join(''),
  );
  const key = (i: number) => {
    const k = keys[i];
    if (!k || !isKey(k)) throw Error('Invalid key');
    return k;
  };
  const active = new Set<string>();
  return data.rows.map(({ add, drop, ...entry }) => {
    if (!isKey(entry.id) || !Number.isFinite(entry.time)) throw Error('Invalid snapshot');
    for (const i of drop) active.delete(key(i));
    if (typeof add === 'number') {
      if (!Number.isSafeInteger(add) || add < 0 || add > keys.length) throw Error('Invalid size');
      for (let i = 0; i < add; i++) active.add(key(i));
    } else for (const i of add) active.add(key(i));
    return { ...entry, keys: [...active] };
  });
}
export function safeQuery(value: string) {
  if (/nsec1|ncryptsec1/i.test(value))
    throw Error('Use a public key. Private keys are not accepted.');
  return value.trim().replace(/^nostr:/i, '');
}
