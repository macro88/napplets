import { problem } from './ui.js';
import { outbox, common, identity, lists, type NostrFilter, type NostrEvent } from '@napplet/sdk';
import {
  address,
  chunks,
  isKey,
  members,
  profile,
  short,
  unique,
  winners,
  type Profile,
} from './model.js';
import { runtimeHasDomain as has } from './domain-availability.js';
export class Source {
  people = new Map<string, Profile>();
  private pending = new Map<string, Promise<boolean>>();
  authors = new Map<string, NostrEvent>();
  constructor(
    readonly user: string,
    private alive: () => boolean,
  ) {}
  check() {
    if (!this.alive()) throw problem('Account changed.');
  }
  async guard() {
    this.check();
    if (!this.user || (await identity.getPublicKey()) !== this.user)
      throw problem('Check the active account.');
    this.check();
  }
  name(k: string) {
    return this.people.get(k)?.name || short(k);
  }
  async query(filters: NostrFilter[], authors?: string[], searchRelay?: string) {
    this.check();
    const result = await outbox.query(filters, {
      ...(authors?.length ? { authors } : {}),
      ...(searchRelay ? { relays: [searchRelay] } : {}),
      limit: 200,
    });
    this.check();
    if (!Array.isArray(result.events) || (result.error && !result.events.length))
      throw problem('Unable to read the relays.');
    const rows = result.events
      .map((r) => r.event)
      .filter((e) => isKey(e.id) && isKey(e.pubkey) && Array.isArray(e.tags));
    return {
      rows,
      partial: !!(result.error || result.incomplete || rows.length !== result.events.length),
    };
  }
  async read(filters: NostrFilter[], authors?: string[]) {
    const r = await this.query(filters, authors);
    if (r.partial) throw problem('Incomplete relay results. Check again before making changes.');
    return r.rows;
  }
  async following() {
    const keys = await identity.getFollows();
    this.check();
    if (!Array.isArray(keys) || keys.some((k) => !isKey(k)))
      throw problem('Could not read Following.');
    return unique(keys);
  }
  async basis() {
    const rows = await this.read([{ kinds: [3], authors: [this.user], limit: 4 }], [this.user]);
    const event = winners(rows.filter((e) => e.kind === 3)).get(this.user);
    if (event?.tags.some(([t, k]) => t === 'p' && (!k || !isKey(k))))
      throw problem('Invalid follow list. Check again.');
    return event;
  }
  ingest(rows: NostrEvent[]) {
    for (const [key, e] of winners(rows.filter((e) => e.kind === 0))) {
      const old = this.authors.get(key);
      if (
        old &&
        (old.created_at > e.created_at || (old.created_at === e.created_at && old.id <= e.id))
      )
        continue;
      const p = profile(e);
      if (p) {
        this.authors.set(key, e);
        this.people.set(key, p);
      }
    }
  }
  private async loadProfiles(authors: string[]) {
    try {
      const page = await this.query([{ kinds: [0], authors, limit: authors.length }], authors);
      this.ingest(page.rows.filter((e) => authors.includes(e.pubkey)));
      return page.partial;
    } catch {
      this.check();
      return true;
    } finally {
      for (const key of authors) this.pending.delete(key);
    }
  }
  async profiles(keys: string[]) {
    let partial = false;
    for (const batch of chunks(unique(keys).filter(isKey))) {
      this.check();
      const waiting = new Set<Promise<boolean>>();
      const missing: string[] = [];
      for (const key of batch) {
        if (this.people.has(key)) continue;
        const read = this.pending.get(key);
        if (read) waiting.add(read);
        else missing.push(key);
      }
      if (missing.length) {
        const read = this.loadProfiles(missing);
        for (const key of missing) this.pending.set(key, read);
        waiting.add(read);
      }
      const results = await Promise.all(waiting);
      partial ||= results.some(Boolean);
    }
    return partial;
  }
  async current(kind: number, owner: string, d: string) {
    const rows = await this.read(
      [{ kinds: [kind], authors: [owner], '#d': [d], limit: 4 }],
      [owner],
    );
    const e = winners(rows, address).get([kind, owner, d].join(':'));
    if (!e) throw problem('This edition could not be verified. Retry when connected.');
    return e;
  }
  async change(keys: string[], remove: boolean) {
    if (!has('common')) throw problem('This shell cannot edit follows.');
    const npubs = await Promise.all(
      keys.map(async (hex) => {
        const value = await common.encodeNip19({ type: 'npub', hex });
        if (!value.ok || !value.value) throw problem('Invalid public key.');
        return value.value;
      }),
    );
    await this.guard();
    try {
      return await (remove ? common.unfollow(...npubs) : common.follow(...npubs));
    } catch {
      return { ok: false, error: 'unknown' };
    }
  }
  async reverse(key: string) {
    const first = await this.query([{ kinds: [3], '#p': [key], limit: 200 }]);
    const found: string[] = [];
    let partial = first.partial;
    for (const authors of chunks([...winners(first.rows).keys()])) {
      const r = await this.query(
        authors.map((k) => ({ authors: [k], kinds: [3], limit: 1 })),
        authors,
      );
      if (r.partial) {
        partial = true;
        continue;
      }
      for (const [k, e] of winners(r.rows)) if (members(e).includes(key)) found.push(k);
    }
    return { found, partial };
  }
  async listKinds() {
    if (!this.user || !has('lists') || !has('relay')) return [];
    try {
      return (await lists.supported())
        .filter((s) => s.supportedItemTypes?.includes('pubkey'))
        .map((s) => s.kind);
    } catch {
      return [];
    }
  }
}
