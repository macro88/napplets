import {
  identity,
  outbox,
  common,
  lists,
  type NostrEvent,
  type EventTemplate,
  type NostrFilter,
} from '@napplet/sdk';
import { capturePosition, returnToPosition, type Position } from './navigation.js';
import { NotePlayback } from './playback.js';
import { newDeliveryId, readDelivery } from './host-delivery.js';
import { runtimeHasDomain } from './domain-availability.js';
import { Sources, SavedState, query, batches, follow } from './gateway.js';
import {
  feedRows,
  featured,
  members,
  newestPacks,
  packTitle,
  replyTags,
  references,
  tag,
  type Entry,
} from './model.js';
import {
  el,
  btn,
  iconButton,
  age,
  state,
  media,
  readingAnchor,
  setBookmarkState,
  restore,
  type Anchor,
} from './view.js';

const stream = document.querySelector<HTMLElement>('#stream')!;
const content = document.querySelector<HTMLElement>('#content')!;
const detail = document.querySelector<HTMLElement>('#detail')!;
const arrival = document.querySelector<HTMLElement>('#arrival')!;
const picker = document.querySelector<HTMLDialogElement>('#picker')!;
type Route = {
  page: 'thread' | 'compose' | 'bookmarks' | 'people' | 'pack' | 'profile' | 'image';
  id?: string;
};
const titles = { thread: 'Thread', compose: 'New note', bookmarks: 'Bookmarks', people: 'Find people', pack: 'Follow pack', profile: 'Profile', image: 'Image' };
type Snapshot = {
  follows?: string[];
  events: NostrEvent[];
  visible: string[];
  anchor?: Anchor;
  since: number;
  route?: Route;
};
type Pending = { id?: string; draft: string; deliveryId?: string; retrying?:boolean };
const emptySnapshot: Snapshot = { events: [], visible: [], since: 0 };
export class Session {
  source: Sources;
  follows = new Set<string>();
  visible = new Set<string>();
  private subs: { close(): void }[] = [];
  private threadSub?: { close(): void };
  private bookmarkIds = new Set<string>();
  private privateLists = false;
  private privateRead = false;
  private bookmarkReadFailed = false;
  private receiptTimer?: number;
  private checkingReceipts = false;
  private live = true;
  private loaded = false;
  private started = 0;
  private historyUntil?: number;
  private partial = false;
  private route?: Route;
  private routeGeneration = 0;
  private savedAnchor?: Anchor;
  private origin?: Position;
  private history: {route: Route; position: Position}[] = [];
  private playback = new NotePlayback();
  private previousFollows?: Set<string>;
  private noticeTimer?: number;
  private saveTimer?: number;
  private busy = new Set<string>();
  private reacted = new Map<string, string>();
  private packs: NostrEvent[] = [];
  private browsing = false;
  private drafts = new Map<string, string>();
  private uncertain = new Map<string, Pending>();
  private store: SavedState;
  private loading = false;
  private paintedFeed = '';
  private incoming = new Map<string, NostrEvent>();
  private batchTimer?: number;
  private enqueue(event: NostrEvent) {
    if (!this.live || this.source.events.has(event.id)) return;
    this.incoming.set(event.id, event);
    if (this.batchTimer !== undefined) return;
    this.batchTimer = window.setTimeout(() => {
      this.batchTimer = undefined;
      const records = [...this.incoming.values()];
      this.incoming.clear();
      void this.receive(records);
    }, 40);
  }
  constructor(readonly account: string) {
    this.source = new Sources(account);
    this.store = new SavedState(
      account,
      () => this.live,
      () => this.notice('Could not save on this device.'),
    );
  }
  notice(s: string) {
    if (!this.live) return;
    const box = document.querySelector('#notice')!;
    box.textContent = s;
    window.clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => {
      box.textContent = '';
    }, 6000);
  }
  async start(thread?: Route) {
    if (!this.account) {
      stream.replaceChildren(state('Loading public notes…'));
      if (thread) void this.open(thread);
      const address = el('input');
      address.id = 'public-note-address';
      address.autocomplete = 'off';
      address.placeholder = 'note1…, nevent1… or event ID';
      const label = el('label', 'label', 'Open a public note');
      label.htmlFor = address.id;
      const form = el('form', 'editor');
      const submit = el('button', 'primary', 'Open note');
      const openAddress = async () => {
        const value = address.value.trim().replace(/^nostr:/i, '');
        let id = value.toLowerCase();
        if (!/^[0-9a-f]{64}$/.test(id)) {
          const decoded = runtimeHasDomain('common') && await Promise.resolve().then(() => common.decodeNip19(value)).catch(() => undefined);
          id = decoded && decoded.ok && (decoded.nip19Type === 'note' || decoded.nip19Type === 'nevent') ? decoded.eventId ?? decoded.hex ?? '' : '';
        }
        if (!this.live) return;
        if (/^[a-f0-9]{64}$/.test(id)) await this.open({page: 'thread', id});
        else this.notice('Enter a public note address or its 64-character event ID.');
      };
      submit.type = 'button';
      submit.onclick = () => void openAddress();
      address.onkeydown = event => {
        if (event.key === 'Enter') { event.preventDefault(); void openAddress(); }
      };
      form.onsubmit = event => event.preventDefault();
      form.append(label, address, submit);
      stream.prepend(form);
      const result = await query([{kinds: [1], limit: 24}]).catch(() => undefined);
      if (!this.live) return;
      const notes = (result?.rows ?? []).filter(e => e.kind === 1);
      await this.source.ingest(notes);
      if (!this.live) return;
      stream.replaceChildren(form, ...notes.map(note => this.card({note, at: note.created_at, reposts: []})));
      if (!result || result.partial) stream.append(state('Public notes could not be loaded.', btn('Retry', () => void this.start())));
      else if (!notes.length) stream.append(state('No public notes found on your relays.'));
      return;
    }
    const cached = await this.store.read('reading', emptySnapshot);
    if (!this.live) return;
    this.started = cached.since;
    this.savedAnchor = cached.anchor;
    this.visible = new Set(cached.visible);
    if (cached.events.length)
      this.historyUntil = Math.min(
        ...cached.events
          .filter((e) => this.visible.has(e.id))
          .map((e) => e.created_at),
      );
    if (!Number.isFinite(this.historyUntil)) this.historyUntil = undefined;
    for (const e of cached.events) this.source.events.set(e.id, e);
    if (cached.follows) {
      this.follows = new Set(cached.follows);
      this.previousFollows = new Set(cached.follows);
      if (cached.events.length) {
        this.renderFeed();
        restore(stream, this.savedAnchor);
      }
    }
    const pending = await this.store.read<Record<string, Pending>>(
      'unconfirmed',
      {},
    );
    if (!this.live) return;
    this.uncertain = new Map(Object.entries(pending));
    this.bookmarkIds = new Set(
      await this.store.read<string[]>('private-saves', []),
    );
    if (!this.live) return;
    await this.refresh();
    if (!this.live) return;
    const resume = thread ?? cached.route;
    if (resume && !this.route) void this.open(resume);
    stream.addEventListener('scroll', this.track, { passive: true });
    this.receiptTimer=window.setInterval(()=>{
      if (document.visibilityState==='visible' && [...this.uncertain.values()].some(s=>s.deliveryId)) void this.reconcile();
    },10000);
    window.addEventListener('online', this.reconnect);
    window.addEventListener('pagehide', this.flush);
  }
  private reconnect = () => {
    void this.refresh();
    void this.reconcile();
  };
  private flush = () => {
    this.remember();
    this.persist();
  };
  private track = () => {
    if (!this.live || !stream.clientHeight) return;
    this.remember();
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persist(), 120);
  };
  private remember() {
    if (stream.clientHeight)
      this.savedAnchor = readingAnchor(stream) ?? this.savedAnchor;
  }
  private persist() {
    if (!this.live || !this.loaded) return;
    const rows = this.rows(),
      index = Math.max(
        0,
        rows.findIndex((r) => r.note.id === this.savedAnchor?.id),
      );
    const ids = new Set(
      rows.slice(Math.max(0, index - 12), index + 30).map((r) => r.note.id),
    );
    const parents = new Set(
      [...ids].map((id) => references(this.source.events.get(id)!).parent),
    );
    const events: NostrEvent[] = [];
    let size = 0;
    for (const e of this.source.events.values()) {
      if (!ids.has(e.id) && !ids.has(tag(e, 'e')) && !parents.has(e.id))
        continue;
      const bytes = JSON.stringify(e).length;
      if (size + bytes > 36000) continue;
      size += bytes;
      events.push(e);
    }
    void this.store.write('reading', {
      events,
      follows: [...this.follows],
      visible: [...this.visible].slice(-1300),
      since: this.started,
      anchor: this.savedAnchor,
      route: this.route,
    });
  }
  private rows() {
    return feedRows(this.source.events, this.follows);
  }
  async refresh() {
    if (this.loading || !this.live) return;
    this.loading = true;
    try {
      const follows = await identity.getFollows();
      if (!this.live) return;
      this.follows = new Set(follows);
      const initial = !this.started;
      const from = this.started || Math.floor(Date.now() / 1000);
      if (!this.loaded && this.source.events.size) {
        this.renderFeed();
        restore(stream, this.savedAnchor);
      }
      this.partial = false;
      for (const sub of this.subs) sub.close();
      this.subs = [];
      // A new follow needs its existing notes even when the account already has a read cursor.
      const added = new Set(follows.filter(k => this.previousFollows && !this.previousFollows.has(k)));
      const groups = [...batches(follows.filter(k => !added.has(k)), 32), ...batches([...added], 32)];
      for (const authors of groups) {
        const backfill = initial || added.has(authors[0]!);
        const filter = { authors, kinds: [1, 6], limit: 80 };
        const sub = outbox.subscribe([{ ...filter, since: from }], { authors });
        this.subs.push(sub);
        sub.on('event', ({ event }) => {
          this.enqueue(event);
        });
        sub.on('closed', () => {
          if (this.live && !this.loading) {
            this.partial = true;
            this.renderFeed();
          }
        });
        let until: number | undefined;
        // Reopening can span several relay pages. Include the boundary second on the next request.
        while (this.live) {
          const page = await query(
            [
              {
                ...filter,
                ...(until !== undefined ? { until } : {}),
                ...(backfill ? {} : { since: from }),
              },
            ],
            authors,
          );
          if (!this.live) return;
          await this.source.ingest(page.rows);
          this.partial ||= page.partial;
          if (!page.rows.length) break;
          const oldest = Math.min(...page.rows.map((e) => e.created_at));
          this.historyUntil = Math.min(this.historyUntil ?? Infinity, oldest);
          if (backfill || page.rows.length < filter.limit || oldest <= from)
            break;
          if (oldest === until) {
            this.partial = true;
            break;
          }
          until = oldest;
        }
      }
      if (!this.live) return;
      for (const row of this.rows()) {
        if (initial || added.has(row.note.pubkey) || row.reposts.some(k => added.has(k))) this.visible.add(row.note.id);
      }
      this.previousFollows = new Set(follows);
      if (initial) this.started = from;
      this.loaded = true;
      this.renderFeed();
      restore(stream, this.savedAnchor);
      this.persist();
      void this.reconcile();
    } catch {
      if (this.live) {
        this.partial = true;
        this.renderFeed(true);
      }
    } finally {
      this.loading = false;
    }
  }
  private async receive(events: NostrEvent[]) {
    try {
      await this.source.ingest(events);
      if (this.live && this.loaded) this.renderFeed();
    } catch {
      if (this.live) {
        this.partial = true;
        this.renderFeed();
      }
    }
  }
  private async older() {
    if (!this.historyUntil || this.loading) return;
    this.loading = true;
    const before = this.historyUntil;
    try {
      for (const authors of batches([...this.follows], 32)) {
        const page = await query(
          [{ authors, kinds: [1, 6], until: before - 1, limit: 64 }],
          authors,
        );
        if (!this.live) return;
        await this.source.ingest(page.rows);
        for (const r of this.rows())
          if (r.at < before) this.visible.add(r.note.id);
        if (page.rows.length)
          this.historyUntil = Math.min(
            this.historyUntil ?? before,
            ...page.rows.map((e) => e.created_at),
          );
      }
      if (before === this.historyUntil) this.historyUntil = undefined;
      this.renderFeed();
    } catch {
      this.notice('Older notes could not be loaded.');
    } finally {
      this.loading = false;
    }
  }
  private catchUp() {
    const pending = this.rows().filter(row => !this.visible.has(row.note.id));
    const oldest = pending.at(-1);
    if (!oldest) return;
    for (const row of pending) this.visible.add(row.note.id);
    this.started = Math.max(this.started, ...pending.map(row => row.at));
    this.renderFeed();
    const target = stream.querySelector<HTMLElement>('[data-note="' + oldest.note.id + '"]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
    this.remember();
    this.persist();
  }
  renderFeed(failed = false) {
    if (!this.live) return;
    const anchor = readingAnchor(stream) ?? this.savedAnchor;
    const rows = this.rows();
    const fresh = rows.filter((r) => !this.visible.has(r.note.id));
    if (fresh.length && this.started) {
      let cue = arrival.querySelector('button');
      if (!cue) {
        cue = btn('', () => this.catchUp(), 'cue');
        arrival.append(cue);
      }
      const label = '↑ ' + fresh.length + ' new ' + (fresh.length === 1 ? 'note' : 'notes');
      if (cue.textContent !== label) cue.textContent = label;
    } else if (arrival.firstChild) {
      arrival.replaceChildren();
    }
    const items = rows.filter((r) => this.visible.has(r.note.id));
    // Keep the actual reading nodes when the only change is an arrival above the passage.
    const projection = JSON.stringify([
      failed,
      this.partial,
      this.follows.size,
      !!this.historyUntil,
      items.map((r) => [
        r.note.id,
        this.source.name(r.note.pubkey),
        r.reposts.map((k) => [k, this.source.name(k)]),
      ]),
    ]);
    if (this.paintedFeed === projection) return;
    this.paintedFeed = projection;
    const fragment = document.createDocumentFragment();
    if (this.partial || failed)
      fragment.append(
        state(
          'Some notes could not be loaded.',
          btn('Retry', () => void this.refresh()),
        ),
      );
    if (!failed && !this.follows.size)
      fragment.append(
        state(
          'Posts from people you follow will appear here',
          btn('Find people', () => void this.open({ page: 'people' })),
        ),
      );
    else if (!items.length && !this.partial)
      fragment.append(state('No notes here yet.'));
    for (const r of items) fragment.append(this.card(r));
    if (this.historyUntil && items.length)
      fragment.append(btn('Load older notes', () => void this.older(), 'pack'));
    if (this.follows.size) fragment.append(btn('Find people', () => void this.open({page: 'people'}), 'pack'));
    const position = stream.contains(document.activeElement) ? capturePosition(stream) : undefined;
    this.playback.stopWithin(stream);
    stream.replaceChildren(fragment);
    if (position) returnToPosition(stream, position);
    else if (anchor) restore(stream, anchor);
  }
  private syncCardActions() {
    if (!this.live) return;
    for (const row of document.querySelectorAll<HTMLElement>('article[data-note]')) {
      const note = this.source.events.get(row.dataset.note!);
      if (!note) continue;
      const heart = row.querySelector<HTMLButtonElement>('[data-action="heart"]');
      const mark = row.querySelector<HTMLButtonElement>('[data-action="bookmark"]');
      const liked = String(this.reacted.has(note.id));
      if (heart && heart.getAttribute('aria-pressed') !== liked) heart.setAttribute('aria-pressed', liked);
      const saved = this.bookmarkIds.has(note.id);
      if (mark && mark.getAttribute('aria-pressed') !== String(saved)) {
        setBookmarkState(mark, this.source.name(note.pubkey), saved);
      }
    }
  }
  private card(row: Entry, inThread = false) {
    const note = row.note,
      name = this.source.name(note.pubkey);
    const art = el('article', 'note');
    art.dataset.note = note.id;
    art.setAttribute('aria-label', 'Note by ' + name);
    art.tabIndex = -1;
    if (row.reposts.length)
      art.append(
        el(
          'p',
          'credit',
          '⇄ ' +
            new Intl.ListFormat('en').format(
              row.reposts.map((k) => this.source.name(k)),
            ) +
            ' reposted',
        ),
      );
    const header = btn('', () => void this.open({page: 'profile', id: note.pubkey}), 'byline'),
      pic = el('span', 'portrait', name.slice(0, 1)),
      identityBox = el('div');
    const photo = this.source.people.get(note.pubkey)?.picture;
    if (photo && runtimeHasDomain('resource')) {
      const image = el('img');
      image.hidden = true;
      image.alt = '';
      pic.replaceChildren(image);
      void this.source.paint(photo, image).then(() => {
        if (image.hidden) pic.textContent = name.slice(0, 1);
      });
    }
    identityBox.append(
      el('strong', '', name),
      el('small', '', age(note.created_at)),
    );
    header.setAttribute('aria-label', 'View profile of ' + name);
    header.append(pic, identityBox);
    const attachment = media(note);
    const playable = attachment && runtimeHasDomain('resource');
    const text = playable ? note.content.replace(attachment.url, '').trim() : note.content;
    const body = inThread ? el('p', 'body', text) :
      btn(text || 'Open discussion', () => void this.open({page: 'thread', id: note.id}), 'body');
    art.append(header, body);
    if (playable && attachment.kind === 'image') {
      const img = el('img', 'attachment');
      img.hidden = true;
      img.alt = attachment.alt || 'Image attached by ' + name;
      const zoom = btn('View image', () => void this.open({page: 'image', id: note.id}), 'image-link');
      zoom.setAttribute('aria-label', 'View image from ' + name);
      zoom.append(img);
      art.append(zoom);
      void this.source.paint(attachment.url, img).then(() => {
        if (!img.hidden && zoom.firstChild?.nodeType === Node.TEXT_NODE) zoom.firstChild.remove();
      });
    } else if (playable && attachment.kind !== 'image') {
      art.append(this.playback.control(attachment.kind, attachment.url, name));
    }
    const actions = el('div', 'actions');
    const reply = iconButton('reply', 'Reply to ' + name, () => {
      void this.open({ page: 'thread', id: note.id }, true);
    });
    const repost = iconButton(
      'repost',
      'Repost ' + name + '’s note',
      () => void this.repost(note),
    );
    let held = false,
      timer = 0;
    const heart = iconButton('heart', 'Like ' + name + '’s note', () => {
      if (!held) void this.react(note, '+');
      held = false;
    });
    heart.setAttribute('aria-pressed', String(this.reacted.has(note.id)));
    heart.setAttribute('aria-haspopup', 'dialog');
    const options = () => {
      held = true;
      this.pick(note);
    };
    heart.onpointerdown = (e) => {
      held = false;
      if (e.button === 0) timer = window.setTimeout(options, 480);
    };
    heart.onpointerup =
      heart.onpointercancel =
      heart.onpointerleave =
        () => clearTimeout(timer);
    heart.oncontextmenu = (e) => {
      e.preventDefault();
      clearTimeout(timer);
      options();
    };
    heart.onkeydown = (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.pick(note);
      }
    };
    const mark = iconButton('bookmark', '', () => void this.bookmark(note));
    setBookmarkState(mark, name, this.bookmarkIds.has(note.id));
    actions.append(reply, repost, heart, mark);
    art.append(actions);
    if (!this.account) {
      actions.replaceChildren(btn('Reply', () => this.notice('Select a Nostr account in your shell to reply.')));
      return art;
    }
    if (inThread) {
      const extra = btn('More reactions', () => this.pick(note), 'extra');
      art.append(extra);
    }
    return art;
  }
  private pick(e: NostrEvent) {
    picker.replaceChildren(el('strong', '', 'Choose a reaction'));
    const group = el('div', 'picker-actions');
    for (const emoji of ['🔥', '❤️', '🤙', '👏', '😂', '🎉', '💜', '👍'])
      group.append(
        btn(emoji, () => {
          picker.close();
          void this.react(e, emoji);
        }),
      );
    const custom = el('input');
    custom.placeholder = 'Another emoji';
    custom.setAttribute('aria-label', 'Another emoji');
    custom.maxLength = 32;
    picker.append(
      group,
      custom,
      btn('React', () => {
        const v = custom.value.trim();
        if (!v) return;
        picker.close();
        void this.react(e, v);
      }),
      btn('Cancel', () => picker.close()),
    );
    if (!picker.open) picker.showModal();
  }
  private async action(key: string, run: () => Promise<void>) {
    if (this.busy.has(key) || !this.live) return;
    this.busy.add(key);
    try {
      await run();
    } catch (e) {
      this.notice(
        e instanceof Error ? e.message : 'Action could not be completed.',
      );
    } finally {
      this.busy.delete(key);
    }
  }
  private async react(note: NostrEvent, reaction: string) {
    if (!runtimeHasDomain('common')) {
      this.notice('Reactions are unavailable in this shell.');
      return;
    }
    await this.action('react/' + note.id, async () => {
      const r = await common.react(note.id, reaction);
      if (!r.ok) throw Error(r.error || 'Reaction declined.');
      if (!this.live) return;
      this.reacted.set(note.id, reaction);
      this.syncCardActions();
      this.notice(reaction === '+' ? 'Liked' : 'Reacted ' + reaction);
    });
  }
  private async repost(note: NostrEvent) {
    await this.action('repost/' + note.id, async () => {
      const r = await outbox.publish({
        kind: 6,
        created_at: Math.floor(Date.now() / 1000),
        content: JSON.stringify(note),
        tags: [
          ['e', note.id],
          ['p', note.pubkey],
        ],
      });
      if (!r.ok) throw Error(r.error || 'Repost declined.');
      this.notice('Reposted');
    });
  }
  private async checkBookmarks() {
    this.privateLists = false;
    this.privateRead = false;
    this.bookmarkReadFailed = false;
    if (!runtimeHasDomain('lists')) return;
    try {
      const support = await lists.supported();
      if (!this.live) return;
      const bookmark = support.find(
        (s) =>
          s.kind === 10003 &&
          s.privateItems === true &&
          (!s.supportedItemTypes || s.supportedItemTypes.includes('event')),
      );
      this.privateLists = Boolean(bookmark);
      if (bookmark && 'privateReadSelector' in bookmark && bookmark.privateReadSelector === 'bookmarks.private.v1') {
        this.privateRead = true;
        try {
          const references = await identity.getList('bookmarks.private.v1');
          if (!this.live) return;
          if (!Array.isArray(references)) throw Error('Unavailable bookmark list');
          this.bookmarkIds = new Set(references.filter(id=>typeof id==='string' && /^[a-f0-9]{64}$/.test(id)));
        } catch {
          this.bookmarkIds.clear();
          this.bookmarkReadFailed = true;
        }
        this.syncCardActions();
      }
    } catch {
      this.privateLists = false;
    }
  }
  private async bookmark(note: NostrEvent) {
    await this.action('bookmark/' + note.id, async () => {
      await this.checkBookmarks();
      if (!this.live) return;
      if (!this.privateLists)
        throw Error('Private bookmarks unavailable in this shell');
      if (this.bookmarkReadFailed) throw Error('Could not read your private bookmarks.');
      const item = {
          itemType: 'event' as const,
          value: note.id,
          visibility: 'private' as const,
        },
        saved = this.bookmarkIds.has(note.id);
      const r = saved
        ? await lists.remove({ kind: 10003 }, [item])
        : await lists.add({ kind: 10003 }, [item], { create: true });
      if (!r.ok) throw Error(r.reason || r.error || 'Bookmark was not saved.');
      if (!this.live) return;
      if (saved) this.bookmarkIds.delete(note.id);
      else this.bookmarkIds.add(note.id);
      if (!this.privateRead) await this.store.write('private-saves', [...this.bookmarkIds]);
      if (!this.live) return;
      this.syncCardActions();
      if (this.route?.page === 'bookmarks') void this.open(this.route);
      this.notice(saved ? 'Bookmark removed' : 'Bookmarked privately');
    });
  }
  selectedThread() {
    return this.route?.page === 'thread' ? this.route : undefined;
  }
  closeDetail() {
    this.playback.stop();
    const previous = this.history.pop();
    if (previous) {
      void this.open(previous.route, false, previous.position);
      return;
    }
    this.routeGeneration++;
    this.threadSub?.close();
    this.route = undefined;
    detail.hidden = true;
    document.querySelector('#app')!.classList.remove('detail-open');
    content.replaceChildren();
    restore(stream, this.savedAnchor);
    if (this.origin) returnToPosition(stream, this.origin);
    this.persist();
  }
  async open(route: Route, focusDraft = false, returning?: Position) {
    if (!this.live) return;
    const current = this.route;
    if (!current) {
      this.remember();
      this.origin = capturePosition(stream);
    } else if (!returning && (current.page !== route.page || current.id !== route.id)) {
      this.history.push({route: current, position: capturePosition(content)});
    }
    this.playback.stop();
    const turn = ++this.routeGeneration;
    this.threadSub?.close();
    this.threadSub = undefined;
    this.route = route;
    detail.hidden = false;
    document.querySelector('#app')!.classList.add('detail-open');
    document.querySelector('#view-title')!.textContent = titles[route.page];
    const backTo = this.history.at(-1)?.route;
    document.querySelector('#back')!.textContent = '‹ ' + (backTo ? titles[backTo.page] : this.account ? 'Following' : 'Public notes');
    if (!focusDraft && !returning) document.querySelector<HTMLElement>('#view-title')!.focus({preventScroll: true});
    content.replaceChildren(state('Loading…'));
    content.scrollTop = 0;
    this.persist();
    if (route.page === 'bookmarks')
      content.replaceChildren(state('Loading bookmarks…'));
    const active = () => this.live && turn === this.routeGeneration;
    try {
      if (route.page === 'profile') {
        const author = route.id!;
        const result = await query([{kinds: [1], authors: [author], limit: 20}], [author]).catch(() => undefined);
        if (!active()) return;
        const notes = (result?.rows ?? []).filter(e => e.pubkey === author && e.kind === 1);
        await this.source.profiles([author]);
        if (!active()) return;
        const person = this.source.people.get(author);
        content.replaceChildren(el('h3', 'packs-title', this.source.name(author)));
        if (this.account && author !== this.account && runtimeHasDomain('common')) {
          const followed = this.follows.has(author);
          content.append(btn(followed ? 'Unfollow' : 'Follow', () => void this.action('follow', async () => {
            await follow([author], followed);
            if (!active()) return;
            await this.refresh();
            if (active()) await this.open(route);
          })));
        }
        if (person?.about) content.append(el('p', 'profile-about', person.about));
        content.append(el('p', 'profile-key', author));
        for (const note of notes.sort((a,b) => b.created_at-a.created_at)) {
          this.source.events.set(note.id, note);
          content.append(this.card({note, at: note.created_at, reposts: []}));
        }
        if (!result || result.partial) content.append(state('Some public notes could not be loaded.', btn('Retry', () => void this.open(route))));
        else if (!notes.length) content.append(state('No recent notes found.'));
        return;
      }
      if (route.page === 'image') {
        const note = await this.source.get(route.id!);
        if (!active()) return;
        const attachment = note && media(note);
        const img = el('img', 'full-image');
        img.alt = attachment?.alt || 'Attached image';
        if (attachment?.kind === 'image') await this.source.paint(attachment.url, img);
        if (active()) content.replaceChildren(img.src ? img : state('Image unavailable.', btn('Retry', () => void this.open(route))));
        return;
      }
      if (route.page === 'compose') {
        await this.editor(undefined, active, true);
        return;
      }
      if (route.page === 'bookmarks') {
        await this.checkBookmarks();
        if (!active()) return;
        if (!this.privateLists) {
          content.replaceChildren(
            state('Private bookmarks unavailable in this shell'),
          );
          return;
        }
        if (this.bookmarkReadFailed) {
          content.replaceChildren(state('Could not read your private bookmarks.'));
          return;
        }
        const records = await Promise.all(
          [...this.bookmarkIds].map((id) => this.source.get(id)),
        );
        if (!active()) return;
        const notes = records.filter((e): e is NostrEvent => e?.kind === 1);
        await this.source.profiles([...new Set(notes.map((e) => e.pubkey))]);
        if (!active()) return;
        content.replaceChildren(
          ...(this.privateRead ? [] : [state('This shell can save privately. It can only show bookmarks saved on this device.')]),
          ...notes.map((note) =>
            this.card({ note, at: note.created_at, reposts: [] }),
          ),
        );
        if (!notes.length)
          content.append(
            state(
              this.bookmarkIds.size
                ? 'Saved notes could not be loaded.'
                : this.privateRead ? 'No private bookmarks yet.' : 'No bookmarks saved on this device yet.',
            ),
          );
        return;
      }
      if (route.page === 'people') {
        await this.people(active);
        return;
      }
      if (route.page === 'pack') {
        await this.pack(route.id!, active);
        return;
      }
      const note = await this.source.get(route.id!);
      if (!active()) return;
      if (!note || note.kind !== 1) {
        content.replaceChildren(
          state(
            'This note is unavailable.',
            btn('Retry', () => void this.open(route)),
          ),
        );
        return;
      }
      await this.source.profiles([note.pubkey]);
      if (!active()) return;
      content.replaceChildren();
      const { parent, root } = references(note);
      if (parent) {
        const context = el('div');
        content.append(context);
        if (root && root !== parent)
          context.append(
            btn(
              'View thread root',
              () => void this.open({ page: 'thread', id: root }),
            ),
          );
        const loadParent = async () => {
          const event = await this.source.get(parent);
          if (!active()) return;
          context.replaceChildren(
            ...(root && root !== parent
              ? [
                  btn(
                    'View thread root',
                    () => void this.open({ page: 'thread', id: root }),
                  ),
                ]
              : []),
          );
          context.append(
            event
              ? btn(
                  'Replying to ' +
                    this.source.name(event.pubkey) +
                    ' · ' +
                    event.content.slice(0, 100),
                  () => void this.open({ page: 'thread', id: parent }),
                )
              : state(
                  'Earlier note unavailable',
                  btn('Load earlier note', () => void loadParent()),
                ),
          );
        };
        void loadParent().catch(() => {
          if (active()) context.textContent = 'Earlier note unavailable';
        });
      }
      content.append(
        this.card({ note, at: note.created_at, reposts: [] }, true),
      );
      if (this.account) await this.editor(note, active, focusDraft);
      if (!active()) return;
      const replies = el('div');
      content.append(replies);
      const replyRows = new Map<string, { element: HTMLElement; name: string }>();
      const showReplies = () => {
        if (!active()) return;
        const notes = [...this.source.events.values()]
          .filter((e) => e.kind === 1 && references(e).parent === note.id)
          .sort(
            (a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id),
          );
        let next = replies.firstElementChild;
        for (const reply of notes) {
          let row = replyRows.get(reply.id);
          const name = this.source.name(reply.pubkey);
          if (!row || row.name !== name) {
            const element = this.card({ note: reply, at: reply.created_at, reposts: [] });
            if (row) {
              const focus = row.element.contains(document.activeElement) ? capturePosition(content) : undefined;
              this.playback.stopWithin(row.element);
              row.element.replaceWith(element);
              if (focus) returnToPosition(content, focus);
            } else {
              replies.insertBefore(element, next);
            }
            row = { element, name };
            replyRows.set(reply.id, row);
          }
          next = row.element.nextElementSibling;
        }
      };
      const filter: NostrFilter = { kinds: [1], '#e': [note.id], limit: 120 };
      const sub = outbox.subscribe([filter]);
      this.threadSub = sub;
      sub.on('event', ({ event }) => {
        if (active())
          void this.source
            .ingest([event])
            .then(showReplies)
            .catch(() => {});
      });
      const page = await query([filter]);
      if (!active()) return;
      await this.source.ingest(page.rows);
      showReplies();
      if (active() && page.partial)
        content.append(state('Some replies could not be loaded.'));
    } catch {
      if (active())
        content.append(
          state(
            'Could not finish loading.',
            btn('Retry', () => void this.open(route)),
          ),
        );
    } finally {
      if (active() && returning) returnToPosition(content, returning);
    }
  }
  private async editor(
    note: NostrEvent | undefined,
    active: () => boolean,
    focus: boolean,
  ) {
    const key = note?.id ?? 'new';
    const value =
      this.drafts.get(key) ?? (await this.store.read('draft/' + key, ''));
    if (!active()) return;
    if (!note) content.replaceChildren();
    const box = el('form', 'editor'),
      label = el(
        'label',
        'label',
        note ? 'Replying to ' + this.source.name(note.pubkey) : 'Public note',
      );
    const input = el('textarea');
    input.id = 'draft';
    label.htmlFor = input.id;
    input.value = value;
    this.drafts.set(key, value);
    const pending = el(
      'span',
      'muted',
      this.uncertain.get(key)?.retrying ? 'Saved for redelivery' : this.uncertain.has(key) ? 'Delivery unconfirmed' : '',
    );
    const send = el('button', 'primary', note ? 'Reply' : 'Post');
    send.type = 'button';
    send.disabled =
      !value.trim() || this.uncertain.has(key) || this.busy.has('send/' + key);
    input.oninput = () => {
      this.drafts.set(key, input.value);
      void this.store.write('draft/' + key, input.value);
      send.disabled =
        !input.value.trim() ||
        this.uncertain.has(key) ||
        this.busy.has('send/' + key);
    };
    pending.setAttribute('role', 'status');
    const author = el('span', 'muted', 'Posting as ' + this.source.name(this.account));
    void this.source.profiles([this.account]).then(() => {
      if (active()) author.textContent = 'Posting as ' + this.source.name(this.account);
    });
    box.append(author, label, input, pending, send);
    content.append(box);
    if (focus) input.focus();
    box.onsubmit = (event) => event.preventDefault();
    send.onclick = () => {
      const value = input.value;
      if (!value.trim() || this.uncertain.has(key)) return;
      void this.action('send/' + key, async () => {
        send.disabled = true;
        pending.textContent = 'Waiting for signing…';
        const template: EventTemplate = {
          kind: 1,
          tags: note ? replyTags(note) : [],
          content: value,
          created_at: Math.floor(Date.now() / 1000),
        };
        if (!active()) return;
        const deliveryId = newDeliveryId();
        this.uncertain.set(key, { draft: value, deliveryId });
        const recorded = await this.store.write(
          'unconfirmed',
          Object.fromEntries(this.uncertain),
        );
        if (!this.live) return;
        if (!recorded) {
          this.uncertain.delete(key);
          void this.store.write(
            'unconfirmed',
            Object.fromEntries(this.uncertain),
          );
          if (active()) {
            pending.textContent = 'Could not save this send. Draft kept.';
            send.disabled = false;
          }
          return;
        }
        let result;
        try {
          const options = {...(note ? {toInboxes:[note.pubkey]} : {}), ...(deliveryId ? {deliveryId} : {})};
          result = await outbox.publish(template, note || deliveryId ? options : undefined);
        } catch {
          result = { ok: false, error: 'publication result unknown' };
        }
        if (!this.live) return;
        this.uncertain.delete(key);
        if (!result.ok) {
          const uncertain =
            /unknown|unconfirmed|timeout|timed out|connection/i.test(
              result.error ?? '',
            ) ||
            ('relays' in result &&
              Object.values(result.relays ?? {}).some(Boolean));
          if (uncertain) {
            this.uncertain.set(key, { id: result.eventId, draft: value, deliveryId });
            if (deliveryId) void this.reconcile();
          }
          await this.store.write(
            'unconfirmed',
            Object.fromEntries(this.uncertain),
          );
          if (active()) {
            pending.textContent = uncertain
              ? 'Delivery unconfirmed'
              : 'Draft kept · ' + (result.error || 'Send declined');
            send.disabled = uncertain || !input.value.trim();
          }
          return;
        }
        await this.store.write(
          'unconfirmed',
          Object.fromEntries(this.uncertain),
        );
        if (this.drafts.get(key) === value) {
          this.drafts.set(key, '');
          await this.store.write('draft/' + key, '');
        }
        if (result.event) this.source.events.set(result.event.id, result.event);
        if (!active()) return;
        const target = note?.id ?? result.eventId ?? result.event?.id;
        if (target) await this.open({ page: 'thread', id: target });
        else this.closeDetail();
        this.notice(note ? 'Reply sent' : 'Note posted');
      });
    };
  }
  private async reconcile() {
    if (this.checkingReceipts || !this.live) return;
    this.checkingReceipts=true;
    try {await this.checkReceipts();} finally {this.checkingReceipts=false;}
  }
  private async checkReceipts() {
    for (const [key, send] of this.uncertain) {
      try {
        let delivered = true;
        let cancelled = false;
        if (send.deliveryId) {
          const receipt = await readDelivery(send.deliveryId);
          if (!this.live || this.uncertain.get(key)!==send || !receipt || (send.id && send.id!==receipt.eventId)) continue;
          if (receipt.state==='pending' || receipt.state==='unconfirmed') {
            const retrying = receipt.state==='pending';
            if (send.retrying!==retrying) {
              this.uncertain.set(key,{...send,retrying,id:receipt.eventId});
              await this.store.write('unconfirmed',Object.fromEntries(this.uncertain));
              if (this.live && this.route && (this.route.id ?? 'new')===key) await this.open(this.route);
            }
            continue;
          }
          cancelled = receipt.state === 'cancelled';
          delivered = receipt.state === 'delivered';
        } else {
          // A public copy does not acknowledge the directed inboxes of a reply.
          if (key !== 'new' || !send.id) continue;
          const e = await this.source.get(send.id);
          if (!this.live || this.uncertain.get(key)!==send || !e || e.pubkey!==this.account) continue;
        }
        this.uncertain.delete(key);
        await this.store.write(
          'unconfirmed',
          Object.fromEntries(this.uncertain),
        );
        if (delivered &&
          (this.drafts.get(key) ??
            (await this.store.read('draft/' + key, ''))) === send.draft
        ) {
          this.drafts.set(key, '');
          await this.store.write('draft/' + key, '');
        }
        if (this.route && (this.route.id ?? 'new') === key)
          await this.open(this.route);
        if (cancelled) this.notice('Redelivery stopped. Draft kept.');
      } catch {
        /* A relay may still have no acknowledgement. Keep the original identity. */
      }
    }
  }
  private async people(active: () => boolean) {
    const curated = await Promise.all(
      featured.map(
        async (p) =>
          (
            await query(
              [
                {
                  kinds: [39089],
                  authors: [p.author],
                  '#d': [p.identifier],
                  limit: 1,
                },
              ],
              [p.author],
            ).catch(() => ({ rows: [] }))
          ).rows,
      ),
    );
    const other = this.browsing
      ? (await query([{ kinds: [39089], limit: 80 }])).rows
      : [];
    if (!active()) return;
    const first = newestPacks(curated.flat()),
      keys = new Set(first.map((e) => e.pubkey + ':' + tag(e, 'd')));
    const rest = newestPacks(other).filter(
      (e) => !keys.has(e.pubkey + ':' + tag(e, 'd')),
    );
    this.packs = [...first, ...rest];
    await this.source.profiles(this.packs.map((e) => e.pubkey));
    if (!active()) return;
    const link = (e: NostrEvent) =>
      btn(
        packTitle(e) +
          ' · ' +
          members(e).length +
          ' people · ' +
          this.source.name(e.pubkey),
        () => void this.open({ page: 'pack', id: e.id }),
        'pack',
      );
    content.replaceChildren(
      el('h3', 'packs-title', 'Featured packs'),
      ...first.map(link),
    );
    if (!first.length)
      content.append(state('Featured packs are unavailable on your relays.'));
    content.append(
      btn(
        'Browse more packs',
        () => {
          this.browsing = true;
          void this.open({ page: 'people' });
        },
        'pack',
      ),
    );
    if (this.browsing) content.append(...rest.map(link));
    if (this.browsing && !rest.length)
      content.append(state('No more packs found on your relays.'));
  }
  private async pack(id: string, active: () => boolean) {
    const e =
      this.packs.find((e) => e.id === id) ?? (await this.source.get(id));
    if (!e || !active()) return;
    const keys = members(e);
    await this.source.profiles(keys);
    if (!active()) return;
    const add = async (selected: string[]) =>
      this.action('follow', async () => {
        if (!runtimeHasDomain('common'))
          throw Error('Following is unavailable in this shell.');
        const latest = newestPacks(
          (
            await query(
              [
                {
                  kinds: [39089],
                  authors: [e.pubkey],
                  '#d': [tag(e, 'd')],
                  limit: 1,
                },
              ],
              [e.pubkey],
            )
          ).rows,
        )[0];
        if (!active()) return;
        if (!latest) throw Error('Could not verify current pack members.');
        if (latest.id !== e.id) {
          this.packs = [latest, ...this.packs.filter((p) => p.id !== e.id)];
          this.notice('Pack updated. Review its members.');
          await this.open({ page: 'pack', id: latest.id });
          return;
        }
        try {
          for (const group of batches(
            selected.filter((k) => !this.follows.has(k)),
            16,
          )) {
            if (!active()) return;
            await follow(group);

          }
        } finally {
          if (active()) {
            await this.refresh();
            if (active()) await this.open({ page: 'pack', id: e.id });
          }
        }
      });
    content.replaceChildren(
      el('h3', 'packs-title', packTitle(e)),
      el('p', 'packs-title', 'Curated by ' + this.source.name(e.pubkey)),
    );
    const all = btn(
      'Follow all ' + keys.length,
      () => void add(keys),
      'primary',
    );
    all.disabled = keys.every((k) => this.follows.has(k));
    content.append(all);
    for (const key of keys) {
      const line = el('div', 'person');
      const profile = btn(this.source.name(key), () => void this.open({page: 'profile', id: key}), 'person-name');
      const remove = () => void this.action('follow', async () => {
        await follow([key], true);
        if (!active()) return;
        await this.refresh();
        if (active()) await this.open({page: 'pack', id});
      });
      line.append(profile, this.follows.has(key) ? btn('Unfollow', remove) : btn('Follow', () => void add([key])));
      content.append(line);
    }
  }
  stop() {
    this.playback.close();
    window.clearInterval(this.receiptTimer);
    window.clearTimeout(this.batchTimer);
    this.incoming.clear();
    this.live = false;
    this.routeGeneration++;
    window.clearTimeout(this.saveTimer);
    window.clearTimeout(this.noticeTimer);
    stream.removeEventListener('scroll', this.track);
    window.removeEventListener('online', this.reconnect);
    window.removeEventListener('pagehide', this.flush);
    for (const sub of this.subs) sub.close();
    this.threadSub?.close();
    this.source.close();
    if (picker.open) picker.close();
  }
}
