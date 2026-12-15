import type { NostrEvent as Event } from '@napplet/sdk';

export type Row = {
  id: string;
  actor: string;
  time: number;
  reason: string;
  text: string;
  event?: Event;
  target?: Event;
  group?: 'reacted' | 'reposted';
  conversation: boolean;
  missing?: boolean;
  indirect?: string;
};
export const hex = (s?: string): s is string => !!s && /^[a-f0-9]{64}$/.test(s);
export const tag = (e: Event, k: string) => e.tags.find((t) => t[0] === k)?.[1];
export const address = (e: Event) =>
  e.kind >= 30000 && e.kind < 40000
    ? [e.kind, e.pubkey, tag(e, 'd') ?? ''].join(':')
    : undefined;
export const supported = [1, 1111, 30023, 21, 22, 34235, 34236];
export function newer(a: Event, b?: Event) {
  return (
    !b ||
    a.created_at > b.created_at ||
    (a.created_at === b.created_at && a.id < b.id)
  );
}
export function references(e: Event) {
  const tags = e.tags.filter((t) => t[0] === 'e');
  const root = tags.find((t) => t[3] === 'root')?.[1];
  const reply = tags.find((t) => t[3] === 'reply')?.[1];
  const legacy = tags.filter((t) => !t[3]);
  if (e.kind === 1111)
    return {
      root: tag(e, 'A') || tag(e, 'E'),
      parent: tag(e, 'a') || tag(e, 'e'),
    };
  if (e.kind === 1)
    return {
      root: root || legacy[0]?.[1],
      parent: reply || legacy.at(-1)?.[1] || root,
    };
  return { root: undefined, parent: tag(e, 'a') || tags.at(-1)?.[1] };
}
export function classify(
  e: Event,
  me: string,
  get: (id?: string) => Event | undefined,
  mentioned: boolean,
): Row | undefined {
  if (e.pubkey === me || ![1, 1111, 6, 16, 7].includes(e.kind)) return;
  const refs = references(e),
    parent = get(refs.parent),
    root = get(refs.root);
  const base = {
    id: e.id,
    actor: e.pubkey,
    time: e.created_at,
    event: e,
    text: e.content,
    conversation: false,
  };
  if ([7, 6, 16].includes(e.kind)) {
    if (!parent || parent.pubkey !== me) return;
    const exact = e.tags.filter((t) => t[0] === 'e').at(-1)?.[1];
    if (exact && exact !== parent.id && tag(e, 'a')) return;
    const group = e.kind === 7 ? 'reacted' : 'reposted';
    return { ...base, group, reason: group, target: parent };
  }
  const quote = e.tags
    .filter((t) => t[0] === 'q')
    .map((t) => get(t[1]))
    .find((q) => q?.pubkey === me);
  const direct = parent?.pubkey === me;
  const conversation = direct || !!quote || mentioned;
  const orphan =
    !!refs.parent && !parent && e.tags.some((t) => t[0] === 'p' && t[1] === me);
  if (!conversation && root?.pubkey !== me && !orphan) return;
  const reason = direct
    ? e.kind === 1111
      ? 'Commented on your ' + kindLabel(parent)
      : 'Replied to you'
    : quote
      ? 'Quoted your ' + kindLabel(quote)
      : mentioned
        ? 'Mentioned you'
        : parent
          ? 'Replied to'
          : root?.pubkey === me
            ? 'In a discussion on your post'
            : 'Unresolved reply';
  return {
    ...base,
    reason,
    conversation,
    target: direct ? parent : quote || parent || root,
    indirect: !conversation ? parent?.pubkey : undefined,
    missing: !!refs.parent && !parent,
  };
}
export function kindLabel(e: Event) {
  return e.kind === 30023
    ? 'article'
    : e.kind === 1111
      ? 'comment'
      : e.kind === 1
        ? 'note'
        : 'video';
}
export function replyTo(e: Event, content: string) {
  const template = { content, created_at: Math.floor(Date.now() / 1000) };
  const refs = references(e);
  if (e.kind === 1) {
    const root = refs.root || e.id;
    if (!hex(root)) throw Error('Invalid root');
    const tags = [['e', root, '', 'root']];
    if (root !== e.id) tags.push(['e', e.id, '', 'reply']);
    tags.push(['p', e.pubkey]);
    return { ...template, kind: 1, tags };
  }
  const scope = e.tags.filter((t) => ['A', 'E', 'K', 'P'].includes(t[0]));
  if (
    e.kind !== 1111 ||
    !refs.root ||
    !tag(e, 'K') ||
    !hex(tag(e, 'P')) ||
    scope.length !== 3
  )
    throw Error('Missing root');
  return {
    ...template,
    kind: 1111,
    tags: [...scope, ['e', e.id, '', e.pubkey], ['k', '1111'], ['p', e.pubkey]],
  };
}
export type Observation = {
  id: string;
  time: number;
  follows: boolean;
  alert?: string;
  since?: boolean;
  seen?: number;
};
export function observe(
  e: Event,
  me: string,
  baseline: boolean,
  last?: Observation,
): Observation {
  if (
    last &&
    (last.time > e.created_at ||
      (last.time === e.created_at && last.id <= e.id))
  )
    return last;
  const follows = e.tags.some((t) => t[0] === 'p' && t[1] === me);
  const next = { id: e.id, time: e.created_at, follows };
  if (last?.follows === follows) return { ...last, ...next };
  if (!follows || !baseline) return next;
  return {
    ...next,
    alert: e.id,
    since: !!last,
    seen: Math.floor(Date.now() / 1000),
  };
}
