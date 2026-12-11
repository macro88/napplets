import {
  outbox,
  storage,
  resource,
  common,
  type NostrEvent,
  type NostrFilter,
  type RelayEventResult,
} from '@napplet/sdk';
import { readingAnchor, restore } from './view.js';
import { runtimeHasDomain } from './domain-availability.js';
import { references, tag, hexKey } from './model.js';
function usableRelay(hint: string) {
  if (typeof hint !== 'string' || !/^wss?:\/\/[^/?#]/i.test(hint) || /[\s\\#]/.test(hint)) return false;
  try {
    const url = new URL(hint);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const shortKey = (pubkey: string) =>
  pubkey.slice(0, 8) + '…' + pubkey.slice(-4);
export type Person = { name: string; about?: string; picture?: string };
export class Sources {
  constructor(private readonly owner: string) {}
  events = new Map<string, NostrEvent>();
  people = new Map<string, Person>();
  private photos = new Map<string, Promise<string>>();
  private closed = false;
  // Outbox attaches these observations to individual verified event rows.
  private observedNotes = new Map<string, { event: NostrEvent; relay: string }>();

  observe({ event, sidecar }: RelayEventResult) {
    if (!this.closed && event.kind === 1 && !this.observedNotes.has(event.id)) {
      const relay = sidecar?.relayHints?.find(usableRelay);
      if (relay) this.observedNotes.set(event.id, { event, relay });
    }
    return event;
  }

  async query(filters: NostrFilter[], authors?: string[]) {
    const result = await outbox.query(
      filters,
      authors?.length ? { authors, limit: 200 } : { limit: 200 },
    );
    if (result.error && !result.events?.length) throw Error(result.error);
    return {
      rows: (result.events ?? []).map(row => this.observe(row)),
      partial: !!(result.error || result.incomplete),
    };
  }

  async repostSource(note: NostrEvent) {
    if (!this.observedNotes.has(note.id)) await this.fetchEvent(note.id, note.pubkey);
    const source = this.observedNotes.get(note.id);
    if (!this.closed && source?.event.pubkey === note.pubkey) return source;
  }

  name(key: string) {
    return this.people.get(key)?.name ?? shortKey(key);
  }
  async ingest(records: NostrEvent[]) {
    if (this.closed) return;
    for (const e of records) if (e.id && e.pubkey) this.events.set(e.id, e);
    const needed = new Set<string>();
    for (const e of records) {
      const id = e.kind === 6 ? tag(e, 'e') : references(e).parent;
      if (id && hexKey(id) && !this.events.has(id)) needed.add(id);
    }
    for (const ids of batches([...needed], 48)) {
      const { rows } = await this.query([{ ids, kinds: [1] }]).catch(() => ({
        rows: [] as NostrEvent[],
      }));
      if (this.closed) return;
      for (const e of rows) this.events.set(e.id, e);
    }
    await this.profiles([
      ...new Set([
        ...(this.owner ? [this.owner] : []),
        ...records.map((e) => e.pubkey),
        ...[...needed]
          .map((id) => this.events.get(id)?.pubkey)
          .filter((p): p is string => !!p),
      ]),
    ]);
  }
  async profiles(keys: string[]) {
    for (const authors of batches(
      keys.filter((k) => !this.people.has(k)),
      48,
    )) {
      const { rows } = await this.query(
        [{ kinds: [0], authors, limit: authors.length }],
        authors,
      ).catch(() => ({ rows: [] as NostrEvent[] }));
      if (this.closed) return;
      for (const e of rows.sort((a, b) => a.created_at - b.created_at)) {
        try {
          const p = JSON.parse(e.content);
          this.people.set(e.pubkey, {
            name: String(p.display_name || p.name || shortKey(e.pubkey)),
            about: typeof p.about === 'string' ? p.about : undefined,
            picture: typeof p.picture === 'string' ? p.picture : undefined,
          });
        } catch {
          /* An invalid profile leaves the public key as the display name. */
        }
      }
    }
  }
  async get(id: string) {
    const known = this.events.get(id);
    if (known) return known;
    return this.fetchEvent(id);
  }
  private async fetchEvent(id: string, author?: string) {
    const r = await outbox.getEvent(id, author ? { author } : undefined);
    if (this.closed) return;
    if (r.result?.event?.id === id && (!author || r.result.event.pubkey === author)) {
      this.events.set(id, r.result.event);
      return this.observe(r.result);
    }
  }
  async paint(url: string, target: HTMLImageElement) {
    if (
      !runtimeHasDomain('resource') ||
      this.closed ||
      !url.startsWith('https://')
    )
      return;
    let image = this.photos.get(url);
    if (!image) {
      image = resource
        .bytes(url)
        .then((blob) => {
          if (
            this.closed ||
            !/^image\/(png|jpeg|gif|webp|avif)$/.test(blob.type)
          )
            return '';
          return URL.createObjectURL(blob);
        })
        .catch(() => '');
      this.photos.set(url, image);
    }
    const src = await image;
    if (src && !this.closed) {
      const scroller = target.closest<HTMLElement>('#stream');
      const anchor = scroller ? readingAnchor(scroller) : undefined;
      target.src = src;
      target.hidden = false;
      if (scroller && anchor) restore(scroller, anchor);
    }
  }
  close() {
    this.closed = true;
    for (const image of this.photos.values())
      void image.then((url) => {
        if (url) URL.revokeObjectURL(url);
      });
    this.photos.clear();
  }
}
export function batches<T>(items: T[], size: number) {
  const groups: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    groups.push(items.slice(i, i + size));
  return groups;
}
export async function follow(keys: string[], remove = false) {
  const npubs = await Promise.all(
    keys.map(async (hex) => {
      const r = await common.encodeNip19({ type: 'npub', hex });
      if (!r.ok || !r.value) throw Error('Could not resolve the profile.');
      return r.value;
    }),
  );
  const result = remove ? await common.unfollow(...npubs) : await common.follow(...npubs);
  if (!result.ok) throw Error(result.error || 'Follow change was declined.');
}
type LocalWrite = { data: string };
const unsaved = new Map<string, Map<string, LocalWrite>>();

export class SavedState {
  private pending: Map<string, LocalWrite>;
  private writes = new Map<string, Promise<boolean>>();
  constructor(
    private account: string,
    private active: () => boolean,
    private failed: () => void,
  ) {
    this.pending = unsaved.get(account) ?? new Map();
    unsaved.set(account, this.pending);
  }
  async read<T>(key: string, fallback: T): Promise<T> {
    const local = this.pending.get(key);
    if (local) {
      void this.flush(key);
      return JSON.parse(local.data) as T;
    }
    const value = await storage.getItem(this.account + '/' + key);
    if (value == null) return fallback;
    return (typeof value === 'string' ? JSON.parse(value) : value) as T;
  }
  write(key: string, value: unknown): Promise<boolean> {
    this.pending.set(key, { data: JSON.stringify(value) });
    return this.flush(key);
  }
  private flush(key: string): Promise<boolean> {
    const inflight = this.writes.get(key);
    if (inflight) return inflight;
    const drain = async () => {
      while (this.active()) {
        const entry = this.pending.get(key);
        if (!entry) return true;
        try {
          await storage.setItem(this.account + '/' + key, entry.data);
        } catch {
          this.failed();
          return false;
        }
        if (this.pending.get(key) === entry) this.pending.delete(key);
      }
      return false;
    };
    const operation = drain().finally(() => this.writes.delete(key));
    this.writes.set(key, operation);
    return operation;
  }
}
