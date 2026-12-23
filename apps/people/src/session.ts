import type { NostrEvent } from '@napplet/sdk';
import { Book } from './store.js';
import { Source } from './source.js';
import { button, el, box, hint, message, Media, row, bar, explain, problem } from './ui.js';
import { members, short, type Tab } from './model.js';
import { capturePlace, directory, keepPlace, restorePlace, validPlace, type Place } from './directory.js';
import { confirmChanges } from './confirm.js';
import { person } from './profile.js';
import { home, discover } from './browse.js';
import { pack } from './pack.js';
import { groups } from './groups.js';
import { runtimeHasDomain as has } from './domain-availability.js';
type Screen = (view: HTMLElement) => unknown;
type Page = { name: string; render: Screen; top: number; focus?: string; place?: Place };
export class Session {
  active = true;
  media = new Media();
  api: Source;
  book: Book;
  tab: Tab = 'Following';
  readonly packChoices = new WeakMap<NostrEvent, Set<string>>();
  checkedNames = new Set<string>();
  filter = '';
  followed = new Set<string>();
  basis?: NostrEvent;
  ready = false;
  refreshing = false;
  newAbove = 0;
  warning = '';
  kinds: number[] = [];
  busy = false;
  private timer = 0;
  private saves = Promise.resolve();
  private stack: Page[] = [];

  private initialTop = 0;
  private initialPlace?: Place;
  constructor(
    readonly me: string,
    readonly root: HTMLElement,
  ) {
    const alive = () => this.active;
    this.api = new Source(me, alive);
    this.book = new Book(me, alive);
  }
  close() {
    this.active = false;
    this.media.close();
    clearTimeout(this.timer);
    this.root.inert = false;
    this.root.replaceChildren();
  }
  get data() {
    return this.book.data;
  }
  get all() {
    return [...this.followed];
  }
  get canEdit() {
    return !!this.me && this.ready && has('common');
  }
  async start() {
    if (this.me) {
      try {
        await this.book.load();
        const saved = await this.book.view();
        if (['Following', 'Discover', 'Groups'].includes(saved?.tab)) this.tab = saved.tab;
        if (typeof saved?.filter === 'string') this.filter = saved.filter;
        this.initialTop = Number(saved?.top) || 0;
        this.initialPlace = validPlace(saved?.place);
      } catch {
        this.warning = 'Local data unavailable. Reopen People to retry.';
      }
      if (!this.active) return;
      if (this.book.history[0]) this.followed = new Set(this.book.history[0].keys);
      const kinds = this.api.listKinds();
      const refreshing = this.refresh();
      if (this.book.history[0]) this.paint();
      await refreshing;
      this.kinds = await kinds;
      if (this.stack.length > 1) {
        if (!this.active) return;
        const status = this.root.querySelector('.refresh-status');
        if (this.ready) status?.remove();
        else if (status) status.textContent = 'Changes paused. Any saved list may be out of date.';
        return;
      }
      if (this.stack.length && this.active) this.capture();
    } else this.tab = 'Discover';
    if (this.active) this.paint();
  }
  async refresh() {
    if (!this.me || this.refreshing) return;
    this.ready = false;
    this.refreshing = true;
    this.newAbove = 0;
    const currentView = this.root.querySelector<HTMLElement>('.content');
    if (currentView) keepPlace(currentView, () => currentView.prepend(this.progress()));
    try {
      const [observed, current] = await Promise.all([
        this.api.basis(),
        this.api.following().catch(() => undefined),
      ]);
      this.api.check();
      if (!observed && (!current || current.length || this.book.history.length || this.basis))
        throw problem('Follow list unavailable.');
      const latest = this.book.history[0];
      const time = this.basis?.created_at ?? latest?.created;
      if (
        observed &&
        time !== undefined &&
        (observed.created_at < time ||
          (observed.created_at === time && observed.id > (this.basis?.id ?? latest!.id)))
      )
        throw problem('Stale list.');
      this.basis = observed;
      const next = new Set(observed ? members(observed) : current);
      if (this.followed.size) {
        for (const key of next) {
          if (this.followed.has(key)) break;
          this.newAbove++;
        }
      }
      this.followed = next;
      if (this.book.ready) {
        this.warning = '';
        if (observed)
          try {
            await this.book.remember(observed.id, this.all, observed.created_at);
          } catch {
            this.warning = 'History could not be saved. Check storage space.';
          }
      }
      this.ready = true;
    } catch {
      if (!this.followed.size) this.followed = new Set(this.book.history[0]?.keys);
    } finally {
      this.refreshing = false;
      if (currentView?.isConnected)
        keepPlace(currentView, () => currentView.querySelector('.refresh-status')?.remove());
    }
  }
  private progress() {
    const notice = hint('Checking Following… Showing older information. Changes paused.');
    notice.classList.add('checking', 'refresh-status');
    return notice;
  }
  async lock(action: () => Promise<void>) {
    if (!this.active || this.busy) return;
    this.busy = true;
    this.root.inert = true;
    try {
      await action();
    } catch (e) {
      if (this.active) message(explain(e));
    } finally {
      this.busy = false;
      if (this.active) this.root.inert = false;
    }
  }
  saveView() {
    if (!this.me || !this.active || !this.book.ready) return;
    clearTimeout(this.timer);
    if (this.stack.length === 1) this.capture();
    const view = {
      tab: this.tab,
      filter: this.filter,
      top: this.stack[0]?.top ?? 0,
      place: this.stack[0]?.place,
    };
    this.saves = this.saves
      .then(() => this.book.saveView(view))
      .catch(() => {
        if (this.active) message('Could not save your place.');
      });
  }
  private capture() {
    const page = this.stack.at(-1)!;
    const body = this.root.querySelector<HTMLElement>('.content')!;
    page.top = body.scrollTop;
    page.focus = (document.activeElement as HTMLElement)?.dataset.focus;
    const following = this.stack.length === 1 && this.tab === 'Following' && !this.filter;
    page.place = capturePlace(body, following ? this.followed : undefined);
  }
  go(name: string, render: Screen) {
    if (!this.active) return;
    this.capture();
    this.stack.push({ name, render, top: 0 });
    this.paint();
  }
  back() {
    if (this.stack.length > 1) this.stack.pop();
    this.paint();
  }
  replace(name: string, render: Screen) {
    this.stack.pop();
    this.stack.push({ name, render, top: 0 });
    this.paint();
  }
  open(tab: Tab) {
    this.tab = tab;
    this.stack = [];
    this.initialTop = 0;
    this.initialPlace = undefined;
    this.newAbove = 0;
    this.paint();
    this.saveView();
  }
  repaint() {
    this.capture();
    this.paint();
  }
  paint() {
    if (!this.active) return;
    this.media.reset();
    if (!this.stack.length)
      this.stack.push({
        name: this.tab,
        top: this.initialTop,
        place: this.initialPlace,
        render: (v) =>
          this.tab === 'Following'
            ? home(this, v)
            : this.tab === 'Groups'
              ? groups(this, v)
              : discover(this, v),
      });
    const page = this.stack.at(-1)!;
    const nav = el('nav');
    for (const t of ['Following', 'Discover', 'Groups'] as Tab[]) {
      const b = button(t, () => this.open(t));
      if (t === this.tab) b.setAttribute('aria-current', 'page');
      nav.append(b);
    }
    const body = box('content');
    body.tabIndex = -1;
    const panel = box('panel');
    if (this.stack.length === 1) {
      panel.append(nav);
      body.onscroll = () => {
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.saveView(), 200);
      };
    } else {
      const prev = this.stack.at(-2)!;
      panel.append(bar(button('← ' + prev.name, () => this.back(), 'back')));
    }
    panel.append(body);
    this.root.replaceChildren(panel);
    if (this.stack.length > 1) {
      nav.className = 'side';
      this.root.prepend(nav);
    }
    if (!this.me) body.append(hint('Sign in through your shell to manage relationships.'));
    else if (this.refreshing) body.append(this.progress());
    else if (!this.ready)
      body.append(
        row(
          'Couldn’t check your follows · Retry',
          () =>
            this.lock(async () => {
              await this.refresh();
              this.repaint();
            }),
          'Changes paused. Any saved list may be out of date.',
        ),
      );
    if (this.warning) body.append(hint(this.warning));
    const run = async () => {
      try {
        await page.render(body);
      } catch (e) {
        if (body.isConnected)
          body.append(
            hint(explain(e)),
            button('Retry', () => this.paint(), 'outline'),
          );
      }
      if (!body.isConnected) return;
      if (page.focus)
        body
          .querySelector<HTMLElement>('[data-focus="' + CSS.escape(page.focus) + '"]')
          ?.focus({ preventScroll: true });
      else if (!body.contains(document.activeElement)) body.focus({ preventScroll: true });
      restorePlace(body, page.place, page.top);
    };
    void run();
  }
  who(k: string) {
    this.go('Profile', (v) => person(this, v, k));
  }
  portrait(k: string, cls = 'avatar') {
    return this.media.picture(this.api.people.get(k)?.picture, this.api.name(k), cls);
  }
  line(k: string, detail?: string, picks?: Set<string>) {
    const p = this.api.people.get(k);
    const b = button('', () => this.go('Profile', (v) => person(this, v, k, picks)), 'person');
    b.dataset.focus = k;
    b.setAttribute(
      'aria-label',
      [this.api.name(k), detail ?? p?.id, short(k), this.ready && this.followed.has(k) ? 'Following' : '']
        .filter(Boolean)
        .join(' '),
    );
    const sub = detail ?? (p?.id || (p?.handle && p.name !== p.handle ? '@' + p.handle : short(k)));
    b.append(
      this.portrait(k),
      box('grow', el('strong', '', this.api.name(k)), el('small', '', sub)),
    );
    return b;
  }
  list(
    keys: string[],
    control?: (k: string) => HTMLElement,
    detail?: (k: string) => string,
    picks?: Set<string>,
  ) {
    const page = this.stack.at(-1)!;
    return directory(this, keys, page.place?.key ?? page.focus, { control, detail, picks });
  }
  followingList(keys: string[], namesChanged: () => void) {
    const page = this.stack.at(-1)!;
    return directory(this, keys, page.place?.key, { namesChanged, localSearch: !!this.filter.trim() });
  }
  resetPlace() {
    const page = this.stack.at(-1)!;
    page.place = undefined;
    page.top = 0;
    page.focus = undefined;
  }
  select(
    keys: string[],
    remove = false,
    source?: NostrEvent,
    verb = remove ? 'unfollow' : 'follow',
    picks = new Set<string>(),
  ) {
    for (const k of picks)
      if (this.followed.has(k) !== remove || !keys.includes(k)) picks.delete(k);
    const review = button('', () => this.review([...picks], remove, source, verb), 'primary');
    const update = () => {
      review.textContent = 'Review ' + picks.size + ' ' + verb + (picks.size === 1 ? '' : 's');
      review.disabled = !picks.size || !this.canEdit;
    };
    const content = this.list(
      keys,
      (k) => {
        if (this.followed.has(k) !== remove)
          return el('small', 'chip', remove ? 'Not followed' : 'Following');
        const b = button(
          '',
          () => {
            if (picks.has(k)) picks.delete(k);
            else picks.add(k);
            b.setAttribute('aria-pressed', String(picks.has(k)));
            b.textContent = picks.has(k) ? '✓' : '';
            update();
          },
          'pick',
          'Select ' + this.api.name(k) + ' ' + short(k),
        );
        b.dataset.select = k;
        b.setAttribute('aria-pressed', String(picks.has(k)));
        b.textContent = picks.has(k) ? '✓' : '';
        return b;
      },
      undefined,
      source && !remove ? picks : undefined,
    );
    update();
    const footer = box(
      'sticky',
      this.canEdit ? review : hint('Read only · Follow changes unavailable.'),
    );
    return box('', content, footer);
  }
  updatedPack(fresh: NostrEvent) {
    this.stack.pop();
    this.replace('Members', (body) => pack(this, body, fresh));
  }
  review(initial: string[], remove = false, source?: NostrEvent, verb?: string) {
    confirmChanges(this, initial, remove, source, verb);
  }
}
