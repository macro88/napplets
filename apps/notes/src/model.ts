import type { NostrEvent } from '@napplet/sdk';

export const hexKey = (key: string) => /^[a-f0-9]{64}$/.test(key);
export const tag = (e: NostrEvent, name: string) =>
  e.tags.find((t) => t[0] === name)?.[1] ?? '';
export function references(e: NostrEvent) {
  const edges = e.tags.filter((t) => t[0] === 'e' && hexKey(t[1] ?? ''));
  const root = edges.find((t) => t[3] === 'root')?.[1];
  const replies = edges.find((t) => t[3] === 'reply')?.[1];
  const legacy = edges.filter((t) => !t[3]);
  return {
    root: root ?? legacy[0]?.[1],
    parent: replies ?? root ?? legacy.at(-1)?.[1],
  };
}
export type Entry = { note: NostrEvent; at: number; reposts: string[] };
export function feedRows(
  events: Map<string, NostrEvent>,
  follows: Set<string>,
): Entry[] {
  const rows = new Map<string, Entry>();
  function include(note: NostrEvent, at: number, by?: string) {
    const row = rows.get(note.id) ?? { note, at, reposts: [] };
    row.at = Math.min(row.at, at);
    if (by && !row.reposts.includes(by)) row.reposts.push(by);
    rows.set(note.id, row);
  }
  for (const e of [...events.values()].sort(
    (a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id),
  )) {
    if (!follows.has(e.pubkey)) continue;
    if (e.kind === 6) {
      const original = events.get(tag(e, 'e'));
      if (
        original?.kind === 1 &&
        (!tag(e, 'p') || tag(e, 'p') === original.pubkey)
      )
        include(original, e.created_at, e.pubkey);
    } else if (e.kind === 1) {
      const parentId = references(e).parent;
      const parent = parentId ? events.get(parentId) : undefined;
      if (!parentId || (parent?.kind === 1 && follows.has(parent.pubkey)))
        include(e, e.created_at);
    }
  }
  return [...rows.values()].sort(
    (a, b) => b.at - a.at || b.note.id.localeCompare(a.note.id),
  );
}
export function replyTags(note: NostrEvent) {
  const root = references(note).root ?? note.id;
  const tags = [['e', root, '', 'root']];
  if (root !== note.id) tags.push(['e', note.id, '', 'reply']);
  tags.push(['p', note.pubkey]);
  return tags;
}
export const featured = [
  {
    author: '64bfa9abffe5b18d0731eed57b38173adc2ba89bf87c168da90517f021e722b5',
    identifier: 'frwuenx3icsi',
  },
  {
    author: 'e771af0b05c8e95fcdf6feb3500544d2fb1ccd384788e9f490bb3ee28e8ed66f',
    identifier: 'f4890691-ed98-4664-968f-d3936bc5c2fe',
  },
];
export const members = (e: NostrEvent) => [
  ...new Set(
    e.tags.filter((t) => t[0] === 'p' && hexKey(t[1] ?? '')).map((t) => t[1]!),
  ),
];
export const packTitle = (e: NostrEvent) =>
  tag(e, 'title') || tag(e, 'name') || tag(e, 'd');
export function newestPacks(events: NostrEvent[]) {
  const packs = new Map<string, NostrEvent>();
  for (const e of events
    .filter((e) => e.kind === 39089)
    .sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id))) {
    const coordinate = e.pubkey + ':' + tag(e, 'd');
    if (!packs.has(coordinate)) packs.set(coordinate, e);
  }
  return [...packs.values()];
}
