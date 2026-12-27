import { uid, clean, validId } from './model.ts';
import type { NostrEvent } from '@napplet/sdk';
type Closable = { close(): void };
type RoutePeer = { id: string; name?: string; reachable: boolean; address?: string; link?: string };
export type Peer = RoutePeer & { roomName?: string; automatic?: boolean };
type Room = { id: string; name?: string; autoAccept?: boolean; address?: string; reachable: number };
type Neighbor = {
  info(): Promise<{ features: string[] }>;
  list(): Promise<Room[]>;
  peers(id: string): Promise<RoutePeer[]>;
  onEvent(f: () => void): Closable;
};
export type Host = Partial<Pick<typeof import('@napplet/sdk'), 'identity' | 'storage' | 'outbox'>> & {
  neighbor?: Neighbor;
  theme?: {
    get(): Promise<{ colors: Record<string, string> }>;
    onChanged(f: (t: { colors: Record<string, string> }) => void): Closable;
  };
};
export function injected(): Host {
  return (window as Window & { napplet?: Host }).napplet ?? {};
}
export const publicKey = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x);
const topic = 'chessmesh-v2';
// Through alpha.3 the sender waited for a move acknowledgement. Those games use a separate topic.
const retired = 'chessmesh-v1';
// One shell approval may cover short messages only. Longer ones travel in parts, sized for
// the worst case where every character of a part needs a second one to escape it.
const partSize = 1800;
const encoder = new TextEncoder();
/** ok: the other phone's shell has it. unsure: signed, but no receipt. no: it was not sent. */
export type Delivery = 'ok' | 'unsure' | 'no';
export type Message = { type: string; data: unknown; sender: string };
type Packet = { id: string; from: string; to: string; type: string; data: unknown; resume?: boolean };
// Peer addresses belong only to Outbox options. Room addresses are never eligible.
export async function routes(n: Neighbor, proximity = false, stale = () => false) {
  const rooms = await n.list();
  const addresses = new Set(rooms.map((r) => r.address)),
    found = new Map<string, Peer>();
  // Only the standard proximity channel gets priority. Display names never identify a peer.
  const automatic = proximity ? rooms.filter((r) => r.autoAccept === true && r.name === 'nearby') : [];
  const nearby = automatic.length === 1 ? automatic[0] : undefined;
  for (const room of rooms) {
    if (stale()) return [];
    if (!room.reachable) continue;
    for (const p of await n.peers(room.id)) {
      if (
        p.reachable &&
        p.link !== 'internet' &&
        p.address &&
        /^neighborhood:\/\/[^/?#\s]+$/.test(p.address) &&
        !addresses.has(p.address)
      ) {
        const peer: Peer = { ...p };
        delete peer.automatic;
        delete peer.roomName;
        if (room.name) peer.roomName = room.name;
        if (room === nearby) peer.automatic = true;
        if (peer.automatic || !found.has(p.address)) found.set(p.address, peer);
      }
    }
  }
  return [...found.values()].sort((a, b) => Number(!!b.automatic) - Number(!!a.automatic));
}
/** Pick the route a player already means, without asking. Anything ambiguous stays a choice. */
export function preferred(peers: Peer[], previous = '') {
  const known = previous ? peers.findIndex((p) => p.address === previous) : -1;
  if (known >= 0) return known;
  // Players match codes in the shell before a phone appears on the live nearby channel.
  const live = peers.filter((p) => p.automatic && p.link === 'proximity');
  // A saved route may be reachable even when nobody just paired on it.
  return live.length === 1 ? peers.indexOf(live[0]!) : -1;
}
type Events = {
  changed(): void;
  joined(): void;
  lost(): void;
  receive(m: Message): void;
};
export class Link {
  available: Peer[] = [];
  peer?: Peer;
  remote = '';
  supportsResume = false;
  name = '';
  status = '';
  /** Set when the search needs the player: the shell refused, or the link kept closing. */
  failed = false;
  /** The shell sent our greeting, so signing for this connection is settled. */
  allowed = false;
  private nonce = uid();
  private partner = '';
  private earlySaves?: { sender: string; from: string; data: unknown };
  private stream?: Closable;
  private updates?: Closable;
  private seen = new Set<string>();
  private answered = new Set<string>();
  private parts = new Map<string, string[]>();
  private generation = 0;
  private proximity = false;
  private refreshing = false;
  private dirty = false;
  private stopped = false;
  private verified = false;
  private since = 0;
  private greeting: Promise<void> = Promise.resolve();
  private retry?: number;
  private attempts = 0;
  constructor(
    private api: Host,
    private user: string,
    private alias: string,
    private events: Events,
    public expected = '',
    private previousAddress = '',
  ) {}
  get connected() {
    return this.verified && !!this.stream && !this.stopped;
  }
  get lastAddress() {
    return this.previousAddress;
  }
  async start() {
    const n = this.api.neighbor;
    if (!n?.peers || !this.api.outbox || !publicKey(this.user)) {
      this.report(
        !publicKey(this.user)
          ? 'Sign in on a compatible shell to play nearby.'
          : 'Nearby play needs direct peer access in your shell.',
      );
      return;
    }
    try {
      const info = await n.info();
      this.proximity = info.features.includes('nearby');
      if (this.stopped) return;
      this.updates = n.onEvent(() => void this.refresh());
      await this.refresh();
    } catch {
      this.report('Nearby access is unavailable. Check permission in your shell.');
    }
  }
  // A single connection can change every room at once. Fold a synchronous burst into
  // one read, then repeat only if a newer notification invalidated that snapshot.
  private async refresh() {
    if (this.stopped) return;
    this.dirty = true;
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      await Promise.resolve();
      while (this.dirty && !this.stopped) {
        this.dirty = false;
        const gen = this.generation;
        const stale = () => this.stopped || this.dirty || gen !== this.generation;
        try {
          const peers = await routes(this.api.neighbor!, this.proximity, stale);
          if (!stale()) this.updateRoutes(peers);
        } catch {
          if (!stale()) this.recover('Could not read nearby connections.');
        }
      }
    } finally {
      this.refreshing = false;
    }
  }
  private updateRoutes(peers: Peer[]) {
    this.available = peers;
    if (this.peer && peers.some((p) => p.address === this.peer!.address)) return;
    if (this.peer) this.disconnect();
    const index = preferred(peers, this.previousAddress);
    if (index >= 0) return this.select(index);
    this.status = peers.length ? 'Choose the phone to play' : '';
    this.events.changed();
  }
  choose(i: number) {
    if (!this.refreshing) this.select(i);
  }
  private select(i: number) {
    if (this.stopped || this.peer) return;
    const p = this.available[i];
    if (!p?.address) return;
    const address = p.address,
      gen = ++this.generation;
    window.clearTimeout(this.retry);
    this.previousAddress = address;
    this.peer = p;
    this.failed = false;
    this.status = '';
    try {
      const sub = this.api.outbox!.subscribe([{ kinds: [1], '#t': [topic, retired], limit: 64 }], {
        relays: [address],
        limit: 64,
      });
      this.stream = sub;
      sub.on('event', (row) => {
        if (gen === this.generation) this.incoming(row.event);
      });
      sub.on('closed', () => {
        if (gen === this.generation) this.recover('The connection keeps closing.');
      });
      this.events.changed();
      this.greeting = this.introduce(gen);
    } catch {
      this.report('This connection cannot receive direct messages.');
    }
  }
  // The first message carries the one approval. Later messages reuse it.
  private async introduce(gen: number) {
    const sent = await this.send('hello', this.alias);
    if (gen !== this.generation) return;
    this.allowed = sent !== 'no' || this.connected;
    if (this.allowed) {
      this.events.changed();
      return;
    }
    this.failed = true;
    this.status = 'The other phone can’t see you yet. Try again and allow signing for the session.';
    this.events.changed();
  }
  private incoming(event: NostrEvent) {
    if (
      event.kind !== 1 ||
      !publicKey(event.pubkey) ||
      !publicKey(event.id) ||
      event.pubkey === this.user ||
      (this.expected && event.pubkey !== this.expected) ||
      event.content.length > 16000
    )
      return;
    const tagged = (name: string) => event.tags.some((t) => t[0] === 't' && t[1] === name);
    let m: Packet & { part?: [number, number] };
    try {
      m = JSON.parse(event.content);
    } catch {
      return;
    }
    if (!m || !validId(m.id) || !validId(m.from) || typeof m.type !== 'string') return;
    const fresh = Math.abs(Date.now() / 1000 - event.created_at) <= 120;
    if (!tagged(topic)) {
      if (tagged(retired) && m.type === 'hello' && fresh && !this.connected) {
        this.status = 'The other phone has an older Chessmesh. Update it to play together.';
        this.events.changed();
      }
      return;
    }
    if (m.type === 'hello') {
      if (fresh) void this.greet(event, m);
      return;
    }
    if (m.to !== this.nonce) return;
    if (this.remote && (event.pubkey !== this.remote || this.partner !== m.from)) return;
    const seen = m.id + (m.part ? ':' + m.part[0] : '');
    if (this.seen.has(seen)) return;
    this.seen.add(seen);
    if (this.seen.size > 2048) this.seen.delete(this.seen.values().next().value!);
    // Direct delivery can overtake the peer's confirmation. Keep at most one
    // hint addressed to this nonce and release it only to the verified pairing.
    if (m.type === 'saved' && !this.connected) {
      this.earlySaves = { sender: event.pubkey, from: m.from, data: m.data };
      return;
    }
    if (m.type === 'present' || m.type === 'confirm') {
      if (this.connected) return;
      this.partner = m.from;
      this.remote = event.pubkey;
      this.name = clean(m.data) || 'Opponent';
      this.supportsResume = m.resume === true;
      // They already know us if we answered their hello.
      if (!this.answered.has(m.from)) void this.send('confirm', this.alias);
      this.answered.add(m.from);
      this.since = event.created_at;
      this.verified = true;
      this.attempts = 0;
      this.failed = false;
      this.status = '';
      const early = this.earlySaves;
      this.earlySaves = undefined;
      this.events.joined();
      if (early && early.sender === this.remote && early.from === this.partner && this.supportsResume)
        this.events.receive({ type: 'saved', data: early.data, sender: early.sender });
    } else if (this.connected) {
      if (m.type === 'bye') {
        this.disconnect();
        void this.refresh();
        return;
      }
      const data = m.part ? this.assemble(m as Packet & { part: [number, number] }) : m.data;
      if (data !== undefined) this.events.receive({ type: m.type, data, sender: event.pubkey });
    }
  }
  private async greet({ pubkey, created_at }: NostrEvent, m: Packet) {
    if (this.answered.has(m.from) || m.from === this.partner) return;
    // The shell can replay an earlier greeting at any time. Only a newer one means they reopened.
    if (this.connected && (pubkey !== this.remote || created_at <= this.since)) return;
    this.answered.add(m.from);
    if (this.connected) {
      this.verified = false;
      this.partner = this.remote = '';
      this.events.lost();
    }
    const gen = this.generation;
    // Answering while our own greeting awaits approval would queue a second request.
    await this.greeting;
    if (gen === this.generation && !this.failed) void this.send('present', this.alias, m.from);
  }
  private assemble(m: Packet & { part: [number, number] }): unknown {
    const [index, total] = m.part;
    if (
      typeof m.data !== 'string' ||
      !Number.isInteger(total) ||
      !Number.isInteger(index) ||
      total < 2 ||
      total > 16 ||
      index < 0 ||
      index >= total
    )
      return;
    const parts = this.parts.get(m.id) ?? Array<string>(total).fill('');
    if (parts.length !== total) return;
    parts[index] = m.data;
    this.parts.set(m.id, parts);
    if (this.parts.size > 8) this.parts.delete(this.parts.keys().next().value!);
    if (parts.some((x) => !x)) return;
    this.parts.delete(m.id);
    try {
      return JSON.parse(parts.join(''));
    } catch {
      return;
    }
  }
  async send(type: string, data: unknown, to = this.partner): Promise<Delivery> {
    if (!this.peer?.address || !this.stream || this.stopped || (!to && type !== 'hello')) return 'no';
    // A replayed hello can elicit a presence response. Only advertise support
    // here. Saved games belong to the verified connection after both nonces match.
    const resume = type === 'present' || type === 'confirm' ? true : undefined;
    const packet = { id: uid(), from: this.nonce, to, type, data, resume };
    const whole = JSON.stringify(packet);
    if (/neighborhood:/i.test(whole)) return 'no';
    if (encoder.encode(whole).length <= 4096) return this.publish(whole);
    // Escape first so a part can never split a character or exceed the byte limit when encoded.
    const text = JSON.stringify(data).replace(
      /[^\x20-\x7e]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
    );
    const total = Math.ceil(text.length / partSize);
    if (total > 16) return 'no';
    for (let i = 0; i < total; i++) {
      const part = { ...packet, part: [i, total], data: text.slice(i * partSize, (i + 1) * partSize) };
      const sent = await this.publish(JSON.stringify(part));
      if (sent !== 'ok') return sent;
    }
    return 'ok';
  }
  private async publish(content: string, last = false): Promise<Delivery> {
    const address = this.peer!.address!,
      gen = this.generation;
    const live = () => last || gen === this.generation;
    try {
      if ((await this.api.identity!.getPublicKey()) !== this.user || !live()) return 'no';
      const reply = await this.api.outbox!.publish(
        { kind: 1, tags: [['t', topic]], content, created_at: Math.floor(Date.now() / 1000) },
        { relays: [address], toOutbox: false },
      );
      if (!live() || (reply.event && reply.event.pubkey !== this.user)) return 'no';
      if (reply.ok && reply.relays?.[address] === true) return 'ok';
      // A signed event without a receipt may have arrived. A refusal never has an ID.
      return reply.eventId || reply.event ? 'unsure' : 'no';
    } catch {
      return 'no';
    }
  }
  private disconnect() {
    const active = this.verified;
    this.generation++;
    this.stream?.close();
    this.stream = undefined;
    this.peer = undefined;
    this.verified = false;
    this.allowed = false;
    this.since = 0;
    this.nonce = uid();
    this.partner = '';
    this.remote = '';
    this.supportsResume = false;
    this.earlySaves = undefined;
    this.name = '';
    this.answered.clear();
    this.parts.clear();
    if (active && !this.stopped) this.events.lost();
  }
  // Keep looking for the same phone, more slowly each time. Then ask.
  private recover(reason: string) {
    if (this.stopped) return;
    this.disconnect();
    this.available = [];
    window.clearTimeout(this.retry);
    if (this.attempts < 5) {
      this.retry = window.setTimeout(() => void this.refresh(), 500 * 2 ** this.attempts++);
      this.events.changed();
    } else this.report(reason + ' Try again.');
  }
  private report(reason: string) {
    if (this.stopped) return;
    this.disconnect();
    this.available = [];
    this.failed = true;
    this.status = reason;
    this.events.changed();
  }
  /** Tell the other player before closing so their game waits instead of timing out. */
  leave() {
    if (this.connected && this.peer?.address)
      void this.publish(
        JSON.stringify({ id: uid(), from: this.nonce, to: this.partner, type: 'bye', data: null }),
        true,
      );
    this.close();
  }
  close() {
    this.stopped = true;
    this.disconnect();
    this.updates?.close();
    window.clearTimeout(this.retry);
  }
}
