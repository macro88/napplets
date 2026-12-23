import {
  outbox,
  relay,
  storage,
  resource,
  common,
  type NostrEvent,
  type NostrFilter,
  type RelayEventResult,
} from '@napplet/sdk';
import { el, readingAnchor, restore } from './view.js';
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
  private fetching = 0;
  private readonly queue: Array<() => void> = [];
  private readonly waiting = new Map<Element, (visible: boolean) => void>();
  private readonly observer = typeof IntersectionObserver === 'undefined' ? undefined :
    new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) this.waiting.get(entry.target)?.(true);
      }
    });

  private async inView(row: Element) {
    if (!this.observer) return true;
    await Promise.resolve();
    if (this.closed || !row.isConnected) return false;
    for (const [other, finish] of this.waiting) if (!other.isConnected) finish(false);
    return new Promise<boolean>(resolve => {
      this.waiting.set(row, visible => {
        this.observer?.unobserve(row);
        this.waiting.delete(row);
        resolve(visible);
      });
      this.observer?.observe(row);
    });
  }

  private async loadPhoto(url: string) {
    if (this.fetching >= 4) await new Promise<void>(resolve => this.queue.push(resolve));
    else this.fetching++;
    try {
      if (this.closed || !runtimeHasDomain('resource')) return '';
      const blob = await resource.bytes(url);
      if (this.closed || !runtimeHasDomain('resource') || !/^image\/(png|jpeg|gif|webp|avif)$/.test(blob.type)) return '';
      return URL.createObjectURL(blob);
    } catch {
      return '';
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.fetching--;
    }
  }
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

  // Separate author filters let the shell resolve a batch of write relays
  // and return partial coverage when the combined route list is too large.
  async authorPage(authors: string[], filter: NostrFilter) {
    const profiles = filter.kinds?.includes(0);
    const limit = profiles ? authors.length : filter.limit ?? 80;
    // Request at most 160 posts per relay, even for 32 busy authors.
    // Profiles need an individual limit so one prolific key cannot crowd out others.
    const groups = profiles ? authors.map(key => [key]) :
      authors.length <= 4 ? [authors] :
      Array.from({length: 5}, (_, index) => authors.filter((_, i) => i % 5 === index));
    const perGroup = profiles ? 1 : groups.length === 1 ? limit : 32;
    const filters = groups.map(group => ({ ...filter, authors: group, limit: perGroup }));
    try {
      const page = await outbox.query(filters, { authors, limit, timeoutMs: 6000 });
      if (page.events?.length || (!page.error && !page.incomplete)) {
        const rows = (page.events ?? []).map(row => this.observe(row))
          .sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id)).slice(0, limit);
        // A busy group can hit its limit before the other groups. Never page
        // past that boundary or the next request would skip its older posts.
        let boundary = 0;
        if (!profiles && groups.length > 1) {
          for (const group of groups) {
            const last = rows.filter(row => group.includes(row.pubkey))[perGroup - 1];
            if (last) boundary = Math.max(boundary, last.created_at);
          }
        }
        return {
          rows: rows.filter(row => row.created_at >= boundary),
          more: rows.length === limit || boundary > 0,
          partial: !!(page.error || page.incomplete),
        };
      }
    } catch {
      // A shell may reject the planned author routes before reading any notes.
    }
    if (this.closed || !runtimeHasDomain('relay')) return { rows: [], partial: true, more: false };
    try {
      const rows = await relay.query([{ ...filter, authors, limit: Math.min(limit, 32) }]);
      return { rows: rows.map(row => this.observe(row)), partial: true, more: rows.length === Math.min(limit, 32) };
    } catch {
      return { rows: [], partial: true, more: false };
    }
  }

  async repostSource(note: NostrEvent) {
    if (!this.observedNotes.has(note.id)) await this.fetchEvent(note.id, note.pubkey);
    const source = this.observedNotes.get(note.id);
    if (!this.closed && source?.event.pubkey === note.pubkey) return source;
  }

  name(key: string) {
    return this.people.get(key)?.name ?? shortKey(key);
  }
  portrait(key: string) {
    const person = this.people.get(key);
    const portrait = el('span', 'mini-avatar');
    portrait.setAttribute('aria-hidden', 'true');
    portrait.dataset.initial = person ? Array.from(person.name)[0] ?? '' : '';
    if (person?.picture && runtimeHasDomain('resource')) {
      const image = el('img');
      image.hidden = true;
      image.alt = '';
      image.onerror = () => image.remove();
      void this.paint(person.picture, image, portrait).then(() => {
        if (!image.hidden && portrait.isConnected) portrait.append(image);
      });
    }
    return portrait;
  }
  async ingest(records: NostrEvent[], onNotes?: () => void) {
    if (this.closed) return;
    for (const e of records) if (e.id && e.pubkey) this.events.set(e.id, e);
    onNotes?.();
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
    if (needed.size) onNotes?.();
    await this.profiles([
      ...(this.owner ? [this.owner] : []),
      ...records.map((e) => e.pubkey),
      ...[...needed]
        .map((id) => this.events.get(id)?.pubkey)
        .filter((p): p is string => !!p),
    ]);
  }
  async profiles(keys: string[], updated?: (authors: string[]) => void, active = () => !this.closed) {
    const missing = [...new Set(keys)].filter(key => !this.people.has(key));
    for (const authors of batches(missing, 32)) {
      if (!active()) return;
      const { rows } = await this.authorPage(authors, { kinds: [0], limit: 1 });
      if (this.closed) return;
      for (const e of rows.sort((a, b) => b.created_at - a.created_at)) {
        if (e.kind !== 0 || !authors.includes(e.pubkey) || this.people.has(e.pubkey)) continue;
        try {
          const p = JSON.parse(e.content);
          const name = [p.display_name, p.displayName, p.name].find(value => typeof value === 'string' && value.trim());
          this.people.set(e.pubkey, {
            name: name?.trim() || shortKey(e.pubkey),
            about: typeof p.about === 'string' ? p.about : undefined,
            picture: typeof p.picture === 'string' ? p.picture : undefined,
          });
        } catch {
          /* An invalid profile leaves the public key as the display name. */
        }
      }
      updated?.(authors);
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
  async paint(url: string, target: HTMLImageElement, row?: Element) {
    if (
      !runtimeHasDomain('resource') ||
      this.closed ||
      !url.startsWith('https://')
    )
      return;
    if (row && !(await this.inView(row))) return;
    let image = this.photos.get(url);
    if (!image) {
      image = this.loadPhoto(url);
      this.photos.set(url, image);
    }
    const src = await image;
    if (!src && this.photos.get(url) === image) this.photos.delete(url);
    if (src && !this.closed && runtimeHasDomain('resource') && (!row || row.isConnected)) {
      const scroller = target.closest<HTMLElement>('#stream');
      const anchor = scroller ? readingAnchor(scroller) : undefined;
      target.src = src;
      target.hidden = false;
      if (scroller && anchor) restore(scroller, anchor);
    }
  }
  close() {
    this.closed = true;
    this.observer?.disconnect();
    for (const finish of this.waiting.values()) finish(false);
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
export async function follow(keys: string[], remove = false, active = () => true) {
  const npubs = await Promise.all(
    keys.map(async (hex) => {
      const r = await common.encodeNip19({ type: 'npub', hex });
      if (!r.ok || !r.value) throw Error('Could not resolve the profile.');
      return r.value;
    }),
  );
  if (!active()) return;
  const result = remove ? await common.unfollow(...npubs) : await common.follow(...npubs);
  if (result.ok) return;
  if (result.error === 'user-denied') {
    throw Error(remove ? 'Unfollow request cancelled.' : 'Follow request cancelled.');
  }
  if (result.error === 'unsupported') throw Error('Following is unavailable in this shell.');
  if (result.error === 'not-signed-in') throw Error('Sign in to change who you follow.');
  if (result.error === 'follow-list-too-large') throw Error('Your follow list is too large for this shell to update.');
  throw Error(remove ? 'The shell could not confirm the unfollow request.' : 'The shell could not confirm the follow request.');
}
type LocalWrite = { data: string };
// Sessions that use the same account share its pending writes, including during a switch back.
const unsaved = new Map<string, LocalWrite>();
const writing = new Map<string, { entry: LocalWrite; done: Promise<boolean> }>();

async function storeEntry(key: string, entry: LocalWrite) {
  try {
    await storage.setItem(key, entry.data);
    if (unsaved.get(key) === entry) unsaved.delete(key);
    return true;
  } catch {
    return false;
  }
}

export class SavedState {
  constructor(
    private account: string,
    private active: () => boolean,
    private failed: () => void,
  ) {}
  async read<T>(key: string, fallback: T): Promise<T> {
    const path = this.account + '/' + key;
    const local = unsaved.get(path);
    if (local) {
      void this.flush(path);
      return JSON.parse(local.data) as T;
    }
    const value = await storage.getItem(path);
    if (value == null) return fallback;
    return (typeof value === 'string' ? JSON.parse(value) : value) as T;
  }
  write(key: string, value: unknown): Promise<boolean> {
    const path = this.account + '/' + key;
    unsaved.set(path, { data: JSON.stringify(value) });
    return this.flush(path);
  }
  retryPending() {
    const prefix = this.account + '/';
    for (const path of unsaved.keys()) {
      if (path.startsWith(prefix)) void this.flush(path);
    }
  }
  private async flush(path: string): Promise<boolean> {
    while (this.active()) {
      const entry = unsaved.get(path);
      if (!entry) return true;
      let job = writing.get(path);
      if (!job) {
        const done = storeEntry(path, entry).finally(() => writing.delete(path));
        job = { entry, done };
        writing.set(path, job);
      }
      if (!(await job.done) && unsaved.get(path) === job.entry) {
        if (this.active()) this.failed();
        return false;
      }
    }
    return false;
  }
}
