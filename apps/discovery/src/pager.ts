import type { NostrFilter } from '@napplet/sdk';
import { KIND, parsePublication, revisionOrder, verifySignedEvent, type CatalogEntry, type Publication, type VerifiedEvent } from './catalog.ts';

export type Query = (filters: NostrFilter[]) => Promise<unknown>;
export type CatalogPageQuery = (reset: boolean, round: string, after: number) => Promise<unknown>;
const PAGE_SIZE = 8;
const MAX_EVENTS = 250;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PAGES = 20;

export function readVerifiedPage(result: unknown, filter: NostrFilter, now: number) {
  if (!Array.isArray(result) || result.length > 32) throw new Error('Unbounded query response');
  const valid = new Map<string, VerifiedEvent>();
  let skipped = false;
  let bytes = 0;
  for (const row of result) {
    const event = verifySignedEvent(row?.event, filter, now);
    if (!event) {
      skipped = true;
      continue;
    }
    bytes += event.bytes;
    if (bytes > 512 * 1024) throw new Error('Unbounded query response');
    valid.set(event.event.id, event);
  }
  return { valid: [...valid.values()].sort((a, b) => revisionOrder(a.event, b.event)), skipped, received: result.length };
}

const MAX_KNOWN_COORDINATES = 1000;

export class RevisionHistory {
  private latest = new Map<string, { timestamp: number; id: string; conflict: boolean }>();

  observe({ address, signed: { event } }: Publication): 'current' | 'conflict' | 'superseded' | 'bounded' {
    const last = this.latest.get(address);
    if (!last && this.latest.size >= MAX_KNOWN_COORDINATES) return 'bounded';
    if (!last || event.created_at > last.timestamp) {
      this.latest.set(address, { timestamp: event.created_at, id: event.id, conflict: false });
      return 'current';
    }
    if (event.created_at < last.timestamp) return 'superseded';
    last.conflict ||= last.id !== event.id;
    return last.conflict ? 'conflict' : 'current';
  }
}

export class CatalogPager {
  readonly until: number;
  private cursor: number;
  private requests = 0;
  private indexed = new Map<string, CatalogEntry>();
  private seen = new Set<string>();
  private bytes = 0;
  private nextLimit = PAGE_SIZE;
  private pending = false;
  private query: Query;
  private now: () => number;
  private history: RevisionHistory;
  private reliable?: Readonly<{query: CatalogPageQuery; round: string}>;
  private acknowledged = 0;
  private anchor: number | undefined;
  partial = false;
  pagesChecked = 0;
  done = false;
  bounded = false;
  gap = false;
  skipped = false;
  reduced = false;
  withheld = false;

  constructor(
    query: Query,
    now: () => number = () => Math.floor(Date.now() / 1000),
    history = new RevisionHistory(),
    reliableQuery?: CatalogPageQuery,
  ) {
    this.query = query;
    this.now = now;
    this.history = history;
    if (reliableQuery) {
      const round = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
      this.reliable = {query: reliableQuery, round};
    }
    this.until = this.cursor = now();
  }

  get entries(): CatalogEntry[] {
    return [...this.indexed.values()].sort((a, b) => revisionOrder(a.publication.signed.event, b.publication.signed.event));
  }

  async more(): Promise<void> {
    if (this.done || this.pending) return;
    this.pending = true;
    try {
      if (this.reliable) await this.readReliable(this.reliable);
      else await this.readLegacyPage();
      this.pagesChecked++;
    } finally {
      this.pending = false;
    }
  }

  private async readLegacyPage(): Promise<void> {
    const page = await this.readPage();
    this.index(page.valid);
    const oldest = page.valid[page.valid.length - 1]?.event.created_at;
    if (oldest === undefined || page.received < this.nextLimit) {
      this.done = true;
    } else if (oldest === this.cursor && !this.done) {
      await this.readBoundary(oldest);
    } else {
      this.cursor = oldest;
    }
  }

  private async readReliable(source: NonNullable<CatalogPager['reliable']>): Promise<void> {
    const raw = await source.query(this.acknowledged === 0, source.round, this.acknowledged);
    if (!raw || typeof raw !== 'object' || Object.keys(raw).length !== 7) throw Error('Invalid catalog page');
    const {page, until, events, more, partial, gap, bounded} = raw as Record<string, unknown>;
    const now = this.now();
    if (typeof page !== 'number' || page !== this.acknowledged + 1 || typeof until !== 'number' || !Number.isSafeInteger(until) ||
        until < 0 || until > now + 120 || (this.anchor !== undefined && until !== this.anchor) ||
        typeof more !== 'boolean' || typeof partial !== 'boolean' || typeof gap !== 'boolean' ||
        typeof bounded !== 'boolean' || (bounded && more)) throw Error('Invalid catalog page');
    const verified = readVerifiedPage(events, {kinds: [KIND], until}, now);
    if (verified.skipped || verified.received !== verified.valid.length) throw Error('Invalid signed catalog page');
    this.index(verified.valid);
    this.anchor = until;
    this.acknowledged = page;
    this.partial = partial;
    this.gap ||= gap;
    this.bounded ||= bounded || (page === MAX_PAGES && more);
    this.done ||= !more || this.bounded;
  }

  private async readPage() {
    for (;;) {
      try {
        return await this.read({ kinds: [KIND], until: this.cursor, limit: this.nextLimit });
      } catch (error) {
        if (this.nextLimit === 2) throw error;
        this.reduced = true;
        this.nextLimit /= 2;
      }
    }
  }

  private async readBoundary(timestamp: number): Promise<void> {
    if (this.requests >= MAX_PAGES) return;
    try {
      const boundary = await this.read({ kinds: [KIND], until: timestamp, since: timestamp, limit: 32 });
      this.index(boundary.valid);
      this.gap ||= boundary.received >= 32 || boundary.skipped;
    } catch {
      this.gap = true;
    }
    if (timestamp === 0) this.done = true;
    else this.cursor = timestamp - 1;
  }

  private async read(filter: NostrFilter) {
    const page = readVerifiedPage(await this.query([filter]), filter, this.now());
    this.skipped ||= page.skipped;
    if (page.received && !page.valid.length) throw new Error('No valid signed events in response');
    if (++this.requests >= MAX_PAGES) this.bounded = this.done = true;
    return page;
  }

  private index(events: VerifiedEvent[]): void {
    for (const verified of events) {
      if (this.seen.has(verified.event.id)) continue;
      if (this.seen.size >= MAX_EVENTS || this.bytes + verified.bytes > MAX_BYTES) {
        this.bounded = this.done = true;
        break;
      }
      this.seen.add(verified.event.id);
      this.bytes += verified.bytes;
      const publication = parsePublication(verified);
      if (!publication) continue;
      const known = this.history.observe(publication);
      if (known === 'bounded') {
        this.bounded = this.done = true;
        break;
      }
      if (known === 'superseded') {
        this.withheld ||= !this.indexed.has(publication.address);
        continue;
      }
      const current = this.indexed.get(publication.address);
      const previous = current?.publication.signed.event;
      if (!previous || verified.event.created_at > previous.created_at) {
        this.indexed.set(publication.address, { publication, conflict: known === 'conflict' });
      } else if (verified.event.created_at === previous.created_at) {
        this.indexed.set(publication.address, {
          publication: revisionOrder(verified.event, previous) < 0 ? publication : current!.publication,
          conflict: true,
        });
      }
    }
  }
}
