import {
  identity,
  outbox,
  common,
  resource,
  type NostrEvent as Event,
  type NostrFilter,
} from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability.js';
import {
  address,
  classify,
  hex,
  newer,
  observe,
  references,
  supported,
  tag,
  type Row,
  type Observation,
} from './model.js';

type Zap = Awaited<ReturnType<typeof identity.getZaps>>[number];
const short = (k: string) => k.slice(0, 8) + '…' + k.slice(-4);
export class Data {
  events = new Map<string, Event>();
  candidates = new Map<string, Event>();
  profiles = new Map<string, { name: string; picture?: string }>();
  mentions = new Set<string>();
  follows?: Set<string>;
  wider?: Set<string>;
  muted = new Set<string>();
  warnings = new Set<string>();
  relays: string[] = [];
  private pictures = new Map<string, Promise<string>>();
  private live?: ReturnType<typeof outbox.subscribe>;
  private zaps: Zap[] = [];
  private filtering = false;
  private incomplete = false;
  baselineReady = false;
  closed = false;
  constructor(readonly me: string) {}
  get = (id?: string) => (id ? this.events.get(id) : undefined);
  name = (key: string) => this.profiles.get(key)?.name ?? short(key);
  remember(e: Event) {
    if (!hex(e.id) || !hex(e.pubkey) || this.muted.has(e.pubkey)) return;
    this.events.set(e.id, e);
    const a = address(e);
    if (a && newer(e, this.get(a))) this.events.set(a, e);
  }
  async query(filters: NostrFilter[], authors?: string[], context = false) {
    if (this.closed) return [];
    try {
      const result = await outbox.query(filters, {
        ...(authors?.length
          ? { authors }
          : this.relays.length
            ? { relays: this.relays }
            : {}),
        limit: 200,
        timeoutMs: 5000,
      });
      const events = (result.events ?? []).map((r) => r.event);
      if (result.error || result.incomplete || events.length >= 200) {
        if (!context) this.incomplete = true;
        this.warnings.add(
          context
            ? 'Some context is unavailable.'
            : 'Some activity may be missing.',
        );
      }
      if (result.error && !events.length && !context) throw Error();
      return events;
    } catch {
      if (!context) this.incomplete = true;
      this.warnings.add(
        context
          ? 'Some context is unavailable.'
          : 'Couldn’t refresh. Some activity may be missing.',
      );
      return [];
    }
  }
  async load() {
    this.warnings.clear();
    this.incomplete = false;
    const [muted, follows] = await Promise.all([
      Promise.resolve()
        .then(() => identity.getMutes())
        .catch(() => undefined),
      Promise.resolve()
        .then(() => identity.getFollows())
        .catch(() => undefined),
    ]);
    if (this.closed) return;
    const [relays, zaps] = await Promise.all([
      Promise.resolve()
        .then(() => identity.getRelays())
        .catch(() => ({})),
      Promise.resolve()
        .then(() => identity.getZaps())
        .catch(() => undefined),
    ]);
    if (this.closed) return;
    this.filtering = Array.isArray(muted);
    if (muted) this.muted = new Set(muted);
    if (!this.filtering)
      this.warnings.add('Mute filtering unavailable. Images hidden.');
    if (!follows) this.warnings.add('Following unavailable.');
    this.follows = follows ? new Set(follows) : undefined;
    this.wider = undefined;
    if (!zaps) this.warnings.add('Zap receipts unavailable.');
    this.zaps = zaps ?? [];
    this.relays = Object.entries(relays)
      .filter(([url, p]) => p.read && url.startsWith('wss://'))
      .map(([url]) => url)
      .slice(0, 8);
    const own = await this.query(
      [{ kinds: supported, authors: [this.me], limit: 48 }],
      [this.me],
      true,
    );
    own.forEach((e) => this.remember(e));
    const ids = own.slice(0, 24).map((e) => e.id),
      addrs = own
        .slice(0, 8)
        .map(address)
        .filter(
          (a): a is string => !!a && new TextEncoder().encode(a).length <= 192,
        );
    const filters = (kinds: number[]): NostrFilter[] => [
      { kinds, '#p': [this.me] },
      ...(kinds.includes(1111) ? [{ kinds: [1111], '#P': [this.me] }] : []),
      ...(ids.length
        ? [
            { kinds, '#e': ids },
            { kinds, '#q': ids },
          ]
        : []),
      ...(addrs.length
        ? [
            { kinds, '#a': addrs },
            { kinds, '#q': addrs },
          ]
        : []),
    ];
    const talk = filters([1, 1111]),
      signals = filters([6, 7, 16]);
    const found = await Promise.all([this.query(talk), this.query(signals)]);
    found.push(await this.query([{ kinds: [3], '#p': [this.me] }]));
    this.baselineReady = !this.incomplete;
    for (const e of found.flat().sort((a, b) => a.created_at - b.created_at))
      this.add(e);
    await this.enrich([...this.candidates.values()]);
    return [
      talk[0],
      talk[1],
      signals[0],
      { kinds: [3], '#p': [this.me] },
      ...talk.filter((f) => f['#q']).slice(0, 1),
    ];
  }
  add(e: Event) {
    if (
      this.closed ||
      this.muted.has(e.pubkey) ||
      !hex(e.id) ||
      !hex(e.pubkey) ||
      e.pubkey === this.me ||
      ![1, 1111, 6, 16, 7, 3].includes(e.kind)
    )
      return false;
    if (this.candidates.has(e.id)) return false;
    this.remember(e);
    this.candidates.set(e.id, e);
    if (this.candidates.size > 720) {
      this.candidates.delete(this.candidates.keys().next().value!);
      this.warnings.add('Showing the latest 720 observed events.');
    }
    return true;
  }
  listen(
    filters: NostrFilter[],
    receive: (e: Event) => void,
    closed: () => void,
  ) {
    const old = this.live;
    this.live = undefined;
    old?.close();
    try {
      const sub = outbox.subscribe(
        filters,
        this.relays.length ? { relays: this.relays } : undefined,
      );
      this.live = sub;
      sub.on('event', (r) => {
        if (!this.closed && this.live === sub && this.add(r.event))
          receive(r.event);
      });
      sub.on('closed', () => {
        if (!this.closed && this.live === sub) closed();
      });
    } catch {
      closed();
    }
  }
  async enrich(items: Event[]) {
    const missing = new Set<string>(),
      people = new Set([this.me]);
    for (const e of items) {
      if (this.muted.has(e.pubkey)) continue;
      people.add(e.pubkey);
      const { root, parent } = references(e);
      for (const ref of [
        root,
        parent,
        ...e.tags.filter((t) => t[0] === 'q').map((t) => t[1]),
      ])
        if (ref && !this.get(ref)) missing.add(ref);
      if (
        [1, 1111].includes(e.kind) &&
        runtimeHasDomain('common') &&
        !this.mentions.has(e.id)
      ) {
        const tokens =
          e.content.match(/\bnostr:(?:npub|nprofile)1[a-z0-9]+\b/gi) ?? [];
        for (const token of tokens.slice(0, 4)) {
          if (this.closed) return;
          const d = await Promise.resolve()
            .then(() => common.decodeNip19(token.slice(6)))
            .catch(() => undefined);
          if (
            d?.ok &&
            (d.nip19Type === 'npub'
              ? d.hex
              : d.nip19Type === 'nprofile'
                ? d.pubkey
                : null) === this.me
          )
            this.mentions.add(e.id);
        }
      }
    }
    for (const z of this.zaps)
      if (hex(z.eventId) && hex(z.sender) && !this.muted.has(z.sender)) {
        people.add(z.sender);
        if (!this.get(z.eventId)) missing.add(z.eventId);
      }
    const ids = [...missing].filter(hex);
    for (let i = 0; i < ids.length; i += 48) {
      const found = await this.query(
        [{ ids: ids.slice(i, i + 48), kinds: [...supported, 9735] }],
        undefined,
        true,
      );
      for (const e of found) {
        this.remember(e);
        if (e.kind !== 9735) people.add(e.pubkey);
      }
    }
    for (const a of [...missing]
      .filter((id) => id.includes(':'))
      .slice(0, 12)) {
      const [kind, key, ...d] = a.split(':');
      if (!hex(key) || !supported.includes(+kind) || this.muted.has(key))
        continue;
      const targets = await this.query(
        [{ authors: [key], kinds: [+kind], '#d': [d.join(':')] }],
        [key],
        true,
      );
      targets.forEach((e) => this.remember(e));
    }
    const keys = [...people].filter(
      (k) => !this.profiles.has(k) && !this.muted.has(k),
    );
    for (let i = 0; i < keys.length; i += 48) {
      const authors = keys.slice(i, i + 48);
      const profiles = await this.query(
        [{ kinds: [0], authors }],
        authors,
        true,
      );
      for (const e of profiles.sort((a, b) => a.created_at - b.created_at)) {
        try {
          const p = JSON.parse(e.content);
          const name = [p.display_name, p.name].find(
            (v) => typeof v === 'string' && v.trim(),
          );
          this.profiles.set(e.pubkey, {
            name: name?.slice(0, 60) || short(e.pubkey),
            picture: typeof p.picture === 'string' ? p.picture : undefined,
          });
        } catch {
          /* Keep key fallback. */
        }
      }
    }
  }
  async lists(keys: string[]) {
    const latest = new Map<string, Event>();
    for (let i = 0; i < keys.length; i += 48) {
      const authors = keys.slice(i, i + 48);
      const lists = await this.query([{ authors, kinds: [3] }], authors, true);
      for (const e of lists)
        if (newer(e, latest.get(e.pubkey))) latest.set(e.pubkey, e);
    }
    return latest;
  }
  async network() {
    if (!this.follows) return;
    const keys = [...this.follows].filter((k) => !this.muted.has(k));
    const lists = await this.lists(keys.slice(0, 192));
    if (lists.size < keys.length)
      this.warnings.add('Wider Network is incomplete.');
    this.wider = new Set(this.follows);
    for (const e of lists.values())
      for (const [t, key] of e.tags)
        if (t === 'p' && hex(key)) this.wider.add(key);
  }
  async followers(previous: Record<string, Observation>, baseline: boolean) {
    const keys = new Set(
      [...this.candidates.values()]
        .filter((e) => e.kind === 3)
        .map((e) => e.pubkey),
    );
    for (const key of Object.keys(previous)) keys.add(key);
    const latest = await this.lists([...keys].slice(0, 384));
    if (latest.size < keys.size) {
      this.warnings.add('Some follower lists unavailable.');
      this.baselineReady = false;
    }
    for (const e of latest.values())
      previous[e.pubkey] = observe(e, this.me, baseline, previous[e.pubkey]);
  }
  rows(previous: Record<string, Observation>) {
    const rows: Row[] = [];
    for (const e of this.candidates.values()) {
      if (this.muted.has(e.pubkey)) continue;
      const row = classify(e, this.me, this.get, this.mentions.has(e.id));
      if (row && !this.muted.has(row.target?.pubkey ?? '')) rows.push(row);
    }
    for (const [actor, v] of Object.entries(previous)) {
      if (v.alert && v.follows && !this.muted.has(actor))
        rows.push({
          id: v.alert,
          actor,
          time: v.seen!,
          reason: v.since
            ? 'Started following you since the last check'
            : 'Follows you · first seen',
          text: '',
          conversation: false,
        });
    }
    for (const z of this.zaps) {
      const row = this.receipt(z);
      if (row) rows.push(row);
    }
    return [...new Map(rows.map((r) => [r.id, r])).values()].sort(
      (a, b) => b.time - a.time || a.id.localeCompare(b.id),
    );
  }
  // The shell must validate the signature, provider and invoice. Verify the
  // projection against the same receipt before associating a public target.
  private receipt(z: Zap): Row | undefined {
    const receipt = this.get(z.eventId);
    if (
      !receipt ||
      receipt.content !== '' ||
      ['p', 'P', 'a', 'e', 'description', 'bolt11'].some(
        (t) => receipt.tags.filter((x) => x[0] === t).length > 1,
      ) ||
      (tag(receipt, 'P') && tag(receipt, 'P') !== z.sender) ||
      receipt.kind !== 9735 ||
      !hex(z.sender) ||
      this.muted.has(z.sender) ||
      !Number.isSafeInteger(z.amount) ||
      z.amount <= 0 ||
      tag(receipt, 'p') !== this.me
    )
      return;
    try {
      const req = JSON.parse(tag(receipt, 'description')!) as Event;
      if (
        ['p', 'amount', 'e', 'a'].some(
          (t) => req.tags.filter((x) => x[0] === t).length > 1,
        ) ||
        req.kind !== 9734 ||
        req.pubkey !== z.sender ||
        req.tags.some((t) => t[0] === 'anon') ||
        tag(req, 'p') !== this.me ||
        req.content !== (z.content ?? '') ||
        !tag(receipt, 'bolt11')
      )
        return;
      if (
        tag(req, 'amount') !== undefined &&
        Number(tag(req, 'amount')) !== z.amount
      )
        return;
      for (const k of ['e', 'a']) if (tag(receipt, k) !== tag(req, k)) return;
      const ref = tag(req, 'e') || tag(req, 'a'),
        target = this.get(ref);
      if (ref && target?.pubkey !== this.me) return;
      if (target && tag(req, 'a') && address(target) !== tag(req, 'a')) return;
      return {
        id: z.eventId,
        actor: z.sender,
        time: receipt.created_at,
        reason: 'Zapped ' + (z.amount / 1000).toLocaleString() + ' sats',
        text: req.content,
        target,
        conversation: !!req.content.trim(),
      };
    } catch {
      return;
    }
  }
  async paint(url: string, img: HTMLImageElement, author: string) {
    if (
      this.closed ||
      this.muted.has(author) ||
      !this.filtering ||
      !runtimeHasDomain('resource') ||
      !url.startsWith('https://') ||
      (author !== this.me && !this.follows?.has(author))
    )
      return;
    let job = this.pictures.get(url);
    if (!job && this.pictures.size < 100) {
      job = resource
        .bytes(url)
        .then((b) =>
          !this.closed && /^image\/(png|jpeg|webp|avif)$/.test(b.type)
            ? URL.createObjectURL(b)
            : '',
        )
        .catch(() => '');
      this.pictures.set(url, job);
    }
    const src = await job;
    if (src && !this.closed && img.isConnected) {
      img.src = src;
      img.hidden = false;
    }
  }
  close() {
    this.closed = true;
    this.live?.close();
    for (const job of this.pictures.values())
      void job.then((url) => {
        if (url) URL.revokeObjectURL(url);
      });
  }
}
