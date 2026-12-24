import {
  bubble,
  cleanName,
  filter,
  makeMessage,
  readable,
  restore,
  usable,
  type Bubble,
  type Host,
  type LocalMessage,
  type Room,
} from './host.ts';
import type { NostrEvent } from '@napplet/sdk';

const prefix = 'room-chat.';
const newest = (a: Bubble, b: Bubble) => a.time - b.time || a.id.localeCompare(b.id);
type History = Map<string, Bubble>;

export class Chat {
  rooms: Room[] = [];
  selected = '';
  features = new Set<string>();
  name = '';
  notice = '';
  readNotice = '';
  ready = false;
  active = true;
  private records = new Map<string, LocalMessage>();
  private history = new Map<string, History>();
  private draining = false;
  private revision = 0;
  private listing?: Promise<void>;
  private visit = 0;
  private stopRooms?: { close(): void };
  private stream?: { close(): void };
  private added = 0;
  private previewTimer = 0;
  private previewIndex = 0;
  private async pollPreview() {
    if (!this.active) return;
    if (!document.hidden) {
      const rooms = this.rooms.filter((r) => r.reachable && r.id !== this.selected);
      if (rooms.length) await this.read(rooms[this.previewIndex++ % rooms.length]!);
    }
    if (this.active) this.previewTimer = window.setTimeout(() => void this.pollPreview(), 8000);
  }

  constructor(
    readonly host: Host,
    readonly author: string,
    private changed: () => void,
  ) {}
  update() {
    if (this.active) this.changed();
  }

  async start() {
    this.stopRooms = this.host.neighbor.onEvent(() => {
      void this.refresh();
    });
    void this.host.neighbor
      .info()
      .then((info) => {
        this.features = new Set(info.features);
        this.update();
      })
      .catch(() => {});
    void this.host.identity
      .getProfile?.()
      .then((profile) => {
        this.name = cleanName(profile?.displayName || profile?.name);
      })
      .catch(() => {});
    // Per-message keys preserve independent enqueues and leave pending text intact at quota.
    for (const key of await this.host.storage.keys()) {
      if (!this.active) return;
      if (!key.startsWith(prefix)) continue;
      const data = await this.host.storage.getItem(key);
      const message = restore(data, this.author, key.slice(prefix.length));
      if (message) this.records.set(message.token, message);
    }
    this.ready = true;
    await this.refresh();
    if (this.active) this.previewTimer = window.setTimeout(() => void this.pollPreview(), 8000);
  }

  /** Resolves once the newest room list is in place. Message previews load afterwards. */
  refresh(): Promise<void> {
    this.listing = this.list(++this.revision);
    return this.listing;
  }
  private async list(version: number): Promise<void> {
    try {
      const rooms = await this.host.neighbor.list();
      if (!this.active) return;
      // A room change started a newer list. Callers need its rooms, so wait for that one.
      if (version !== this.revision) return this.listing;
      const former = this.rooms;
      this.rooms = rooms.filter(usable);
      this.notice = '';
      if (this.selected && !this.room(this.selected)) this.open('');
      this.update();
      if (this.ready) {
        this.added++;
        void this.drain();
      }
      const refresh = this.rooms.filter(
        (r) =>
          r.id !== this.selected &&
          (!this.history.has(r.id) ||
            former.find((old) => old.id === r.id)?.reachable !== r.reachable),
      );
      void this.preview(refresh, version);
    } catch {
      if (!this.active) return;
      if (version !== this.revision) return this.listing;
      this.rooms = [];
      this.open('');
      this.notice = 'Could not read your neighbourhoods. Check Nearby access, then refresh.';
      this.update();
    }
  }
  private async preview(rooms: Room[], version: number) {
    for (const room of rooms) {
      if (!this.active || version !== this.revision) break;
      await this.read(room);
    }
  }

  room(id = this.selected) {
    return this.rooms.find((r) => r.id === id);
  }
  messages(id: string): Bubble[] {
    const joined = new Map(this.history.get(id));
    for (const m of this.records.values())
      if (m.roomId === id) {
        const b = bubble(m.event, m.author, m.token);
        joined.set(b.id, { ...b, status: m.status });
      }
    return [...joined.values()].sort(newest);
  }

  private receive(room: Room, events: NostrEvent[]) {
    if (!this.active || this.room(room.id)?.address !== room.address) return;
    const history = this.history.get(room.id) ?? new Map<string, Bubble>();
    for (const e of events)
      if (readable(e)) {
        const b = bubble(e, e.pubkey, e.id);
        history.set(b.id, b);
      }
    const rows = [...history.values()].sort(newest).slice(-60);
    this.history.set(room.id, new Map(rows.map((b) => [b.id, b])));
    this.update();
  }
  private async read(room: Room) {
    try {
      const result = await this.host.outbox.query([filter], {
        relays: [room.address],
        limit: 60,
        timeoutMs: 3500,
      });
      if (this.selected === room.id && (result.incomplete || result.error))
        this.readNotice = 'Some room history is unavailable.';
      this.receive(
        room,
        result.events.map((r) => r.event),
      );
    } catch {
      if (this.active && this.selected === room.id) {
        this.readNotice = 'Could not load room history.';
        this.update();
      }
    }
  }

  open(id: string) {
    const visit = ++this.visit;
    this.stream?.close();
    this.stream = undefined;
    this.selected = id;
    this.readNotice = '';
    this.update();
    const room = this.room(id);
    if (!room) return;
    const current = () => this.active && this.visit === visit && this.selected === id;
    try {
      const stream = this.host.outbox.subscribe([filter], { relays: [room.address], limit: 60 });
      this.stream = stream;
      stream.on('event', (row) => {
        if (current()) this.receive(room, [row.event]);
      });
      stream.on('closed', () => {
        if (current()) {
          this.readNotice = 'Live updates paused. Reconnect to this room.';
          this.update();
        }
      });
    } catch {
      this.readNotice = 'Live updates are unavailable. Refresh to check for messages.';
      this.update();
    }
    void this.read(room);
  }
  async enqueue(roomId: string, text: string) {
    if (!this.ready || !this.room(roomId)) throw Error('Open a current room first.');
    const m = makeMessage(this.author, roomId, text, this.name);
    if ((await this.host.identity.getPublicKey()) !== this.author || !this.active)
      throw Error('The active account changed.');
    await this.host.storage.setItem(prefix + m.token, JSON.stringify(m));
    if (!this.active) return;
    this.records.set(m.token, m);
    this.update();
    this.added++;
    void this.drain();
  }
  async retry(token: string) {
    const m = this.records.get(token);
    if (!m || !['unknown', 'held'].includes(m.status)) return;
    await this.save({ ...m, status: 'waiting' });
    this.added++;
    void this.drain();
  }
  private async save(m: LocalMessage) {
    if (!this.active) return;
    await this.host.storage.setItem(prefix + m.token, JSON.stringify(m));
    if (this.active) {
      this.records.set(m.token, m);
      this.update();
    }
  }
  async drain() {
    if (!this.ready || this.draining || !this.active || document.hidden) return;
    this.draining = true;
    const version = this.added;
    try {
      for (const item of [...this.records.values()].sort(
        (a, b) => a.event.created_at - b.event.created_at,
      )) {
        if (!this.active || document.hidden) break;
        const m = this.records.get(item.token);
        const room = m && this.room(m.roomId);
        if (!m || m.status !== 'waiting' || !room?.reachable) continue;
        if ((await this.host.identity.getPublicKey()) !== this.author || !this.active) return;
        await this.save({ ...m, status: 'sending' }); // Durable before crossing the signing boundary.
        if (!this.active) return;
        if (!this.room(m.roomId)?.reachable || this.room(m.roomId)?.address !== room.address) {
          await this.save(m);
          continue;
        }
        let status: LocalMessage['status'] = 'unknown';
        try {
          const answer = await this.host.outbox.publish(m.event, {
            toOutbox: false,
            relays: [room.address],
          });
          if (
            answer.ok &&
            answer.relays?.[room.address] === true &&
            (!answer.event || answer.event.pubkey === this.author)
          )
            status = 'sent';
          else if (
            answer.relays?.[room.address] === false ||
            /denied|declin|cancel|reject/i.test(answer.error ?? '')
          )
            status = 'held';
        } catch {
          /* The shell may have dispatched the event before the response was lost. */
        }
        await this.save({ ...m, status });
      }
      // Keep recent outgoing history, freeing capacity only after confirmed sends.
      const completed = [...this.records.values()]
        .filter((m) => m.status === 'sent')
        .sort((a, b) => b.event.created_at - a.event.created_at);
      for (const m of completed.slice(48)) {
        if (!this.active) return;
        await this.host.storage.removeItem(prefix + m.token);
        this.records.delete(m.token);
      }
    } catch {
      this.notice = 'Could not update the send queue. Reopen Shortwave to recover saved messages.';
      this.update();
    } finally {
      this.draining = false;
      if (this.active && this.added !== version) void this.drain();
    }
  }

  close() {
    this.active = false;
    this.visit++;
    clearTimeout(this.previewTimer);
    this.stream?.close();
    this.stopRooms?.close();
  }
}
