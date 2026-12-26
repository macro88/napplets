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
const topic = 'chessmesh-v1';
export type Message = { type: string; data: unknown; sender: string };
type Packet = { id: string; from: string; to: string; type: string; data: unknown };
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
export class Link {
  available: Peer[] = [];
  peer?: Peer;
  remote = '';
  name = '';
  status = 'Looking for a player';
  private nonce = uid();
  private partner = '';
  private stream?: Closable;
  private updates?: Closable;
  private expiry?: number;
  private seen = new Set<string>();
  private generation = 0;
  private proximity = false;
  private refreshing = false;
  private dirty = false;
  private needsChoice = false;
  private stopped = false;
  private lastHello = 0;
  private verified = false;
  private greeting = false;
  constructor(
    private api: Host,
    private user: string,
    private alias: string,
    private changed: () => void,
    private lost: () => void,
    private receive: (m: Message) => void,
    private expected = '',
    private previousAddress = '',
  ) {}
  get lastAddress() {
    return this.previousAddress;
  }
  get connected() {
    return this.verified && !!this.stream && !this.stopped;
  }
  get code() {
    return [this.nonce, this.partner]
      .sort()
      .map((x) => String(parseInt(x.slice(0, 6), 16) % 1000).padStart(3, '0'))
      .join(' ');
  }
  async start() {
    const n = this.api.neighbor;
    if (!n?.peers || !this.api.outbox || !publicKey(this.user)) {
      this.status = !publicKey(this.user)
        ? 'Sign in on a compatible shell to play nearby.'
        : 'Nearby play needs direct peer access in your shell.';
      this.changed();
      return;
    }
    try {
      const info = await n.info();
      this.proximity = info.features.includes('nearby');
      if (this.stopped) return;
      this.updates = n.onEvent(() => void this.refresh());
      this.expiry = window.setTimeout(() => {
        if (!this.connected) {
          this.close();
          this.status = 'Search expired. Try again.';
          this.changed();
        }
      }, 120000);
      await this.refresh();
    } catch {
      this.fail('Nearby access is unavailable. Check permission in your shell.');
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
          if (!stale()) this.fail('Could not read nearby connections. Try again.');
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
    // An unrelated last remaining route must never inherit the prior selection.
    if (peers.length > 1) this.needsChoice = true;
    const index = this.previousAddress
      ? peers.findIndex((p) => p.address === this.previousAddress)
      : !this.needsChoice && peers.length === 1
        ? 0
        : -1;
    if (index >= 0) return this.select(index);
    this.status = peers.length
      ? 'Choose your verified connection'
      : 'Connect both phones using your shell’s nearby controls. We’ll keep looking here.';
    this.changed();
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
    this.previousAddress = address;
    this.peer = p;
    this.status = 'Waiting for the other player to choose Play nearby.';
    try {
      const sub = this.api.outbox!.subscribe([{ kinds: [1], '#t': [topic], limit: 64 }], {
        relays: [address],
        limit: 64,
      });
      this.stream = sub;
      sub.on('event', (row) => {
        if (gen === this.generation) this.incoming(row.event);
      });
      sub.on('closed', () => {
        if (gen === this.generation) this.fail('The direct connection closed. Try again.');
      });
      this.changed();
      void this.send('hello', this.alias);
    } catch {
      this.fail('This connection cannot receive direct messages.');
    }
  }
  private incoming(event: NostrEvent) {
    if (
      event.kind !== 1 ||
      !publicKey(event.pubkey) ||
      !publicKey(event.id) ||
      event.pubkey === this.user ||
      !event.tags.some((t) => t[0] === 't' && t[1] === topic) ||
      event.content.length > 16000
    )
      return;
    if (this.expected && event.pubkey !== this.expected) return;
    let m: Packet;
    try {
      m = JSON.parse(event.content);
    } catch {
      return;
    }
    if (!m || !validId(m.id) || !validId(m.from) || this.seen.has(m.id) || typeof m.type !== 'string') return;
    if (m.type === 'hello') {
      if (
        Math.abs(Date.now() / 1000 - event.created_at) > 120 ||
        this.connected ||
        Date.now() - this.lastHello < 250
      )
        return;
      this.lastHello = Date.now();
      void this.send('present', this.alias, m.from);
      return;
    }
    if (m.to !== this.nonce) return;
    if (this.remote && (event.pubkey !== this.remote || this.partner !== m.from)) return;
    this.seen.add(m.id);
    if (this.seen.size > 2048) this.seen.delete(this.seen.values().next().value!);
    if (m.type === 'present' || m.type === 'confirm') {
      if (this.connected) return;
      this.partner = m.from;
      this.remote = event.pubkey;
      this.name = clean(m.data) || 'Opponent';
      if (!this.greeting) {
        this.greeting = true;
        void this.send('confirm', this.alias, m.from);
      }
      this.verified = true;
      this.status = 'Ready to play';
      this.changed();
    } else if (this.connected && event.pubkey === this.remote) {
      if (m.type === 'bye') {
        this.fail('The other player left.');
        return;
      }
      this.receive({ type: m.type, data: m.data, sender: event.pubkey });
    }
  }
  async send(type: string, data: unknown, to = this.partner) {
    const address = this.peer?.address,
      gen = this.generation;
    if (!address || !this.stream || this.stopped || (!to && type !== 'hello')) return false;
    const content = JSON.stringify({ id: uid(), from: this.nonce, to, type, data });
    if (content.length > 16000 || /neighborhood:/i.test(content)) return false;
    try {
      if ((await this.api.identity!.getPublicKey()) !== this.user || gen !== this.generation) return false;
      const reply = await this.api.outbox!.publish(
        { kind: 1, tags: [['t', topic]], content, created_at: Math.floor(Date.now() / 1000) },
        { relays: [address], toOutbox: false },
      );
      if (gen !== this.generation) return false;
      if (reply.ok && reply.relays?.[address] === true && (!reply.event || reply.event.pubkey === this.user))
        return true;
    } catch {
      /* A rejected signature or lost receipt never confirms delivery. */
    }
    if (gen === this.generation) {
      this.status = 'Send unconfirmed. Check the connection or approval request.';
      this.changed();
    }
    return false;
  }
  private disconnect() {
    const active = this.connected;
    this.generation++;
    this.stream?.close();
    this.stream = undefined;
    this.peer = undefined;
    this.verified = false;
    this.greeting = false;
    this.nonce = uid();
    this.partner = '';
    this.remote = '';
    this.name = '';
    this.lastHello = 0;
    if (active && !this.stopped) this.lost();
  }
  private fail(reason: string) {
    if (this.stopped) return;
    this.disconnect();
    this.available = [];
    this.status = reason;
    this.changed();
  }
  close() {
    this.stopped = true;
    this.disconnect();
    this.updates?.close();
    window.clearTimeout(this.expiry);
  }
}
