import { ActivityList } from './list.js';
import { ReplyEditor } from './editor.js';
import { Controls } from './controls.js';
import { type NostrEvent } from '@napplet/sdk';
import { reader } from './reader.js';
import { Review } from './review.js';
import { Data } from './data.js';
import { Store, type Audience } from './store.js';
import { type Row } from './model.js';
import { View, el, button, select } from './view.js';

const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const stream = $('#stream'),
  detail = $('#detail'),
  controls = $('#controls'),
  notice = $('#notice'),
  sheet = $<HTMLDialogElement>('dialog');
const scroll = () =>
  getComputedStyle(stream).overflowY === 'visible' ? $('#inbox') : stream;
const wide = () => matchMedia('(min-width:900px)').matches;
export class Inbox {
  private data: Data;
  private view: View;
  private store: Store;
  private all = false;
  private rows: Row[] = [];
  private selected?: Row;
  private busy = false;
  private list: ActivityList;
  private controls: Controls;
  private warnings = new Set<string>();
  private abort = new AbortController();
  private review: Review;
  private watch = 0;
  private saveTimer = 0;
  private resumeId?: string;
  private updates = Promise.resolve();
  private formVersion = 0;
  private editor: ReplyEditor;
  private seen = new Set<string>();
  constructor(me: string) {
    this.data = new Data(me);
    this.view = new View(this.data);
    this.store = new Store(me, (message) => {
      if (!this.data.closed) {
        this.warnings.add(message);
        this.status();
      }
    });
    this.review = new Review(this.store);
    this.controls = new Controls(this.data, this.store, {
      visible: () => this.rows.filter((r) => this.eligible(r)),
      switch: (all, name) => this.switch(all, name),
      mark: (ids) => this.review.mark(ids),
      anchor: () => this.anchor(),
      refresh: () => this.refresh(),
      render: () => this.render(),
    });
    this.list = new ActivityList(this.data, this.view, this.store, {
      visible: () =>
        this.rows.filter(
          (r) => this.eligible(r) && !this.state.pending.includes(r.id),
        ),
      selected: () => this.selected?.id,
      open: (row) => this.open(row),
      reader: (row) => this.reader(row),
      render: () => this.render(),
      anchor: () => this.anchor(),
      refresh: () => this.refresh(),
    });
    this.editor = new ReplyEditor(
      this.data,
      this.view,
      this.store,
      () => this.selected?.id,
    );
  }
  private get state() {
    return this.store.state;
  }
  private get scope() {
    return this.all ? 'All' : this.state.audience;
  }
  private eligible(r: Row) {
    return (
      this.all ||
      (r.conversation &&
        (this.state.audience === 'Everyone' ||
          !!(
            this.state.audience === 'Following'
              ? this.data.follows
              : this.data.wider
          )?.has(r.actor)))
    );
  }
  async start() {
    const { signal } = this.abort;
    await this.store.start();
    if (signal.aborted) return;
    this.seen = new Set(this.state.known);
    this.all = this.state.all;
    this.resumeId = this.state.selected;
    $('#talk').onclick = () => this.switch(false);
    $('#all').onclick = () => this.switch(true);
    $('#more').onclick = () => this.controls.menu();
    document.addEventListener(
      'scroll',
      () => {
        this.review.pause();
        clearTimeout(this.saveTimer);
        this.saveTimer = window.setTimeout(() => {
          this.anchor();
          void this.store.persist();
        }, 300);
      },
      { signal, capture: true },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        this.review.pause();
        if (!document.hidden) void this.refresh();
      },
      { signal },
    );
    window.addEventListener('online', () => void this.refresh(), { signal });
    window.addEventListener('blur', () => this.review.pause(), { signal });
    await this.refresh();
    if (!signal.aborted) {
      this.watch = window.setInterval(() => this.review.review(), 200);
      const row = this.rows.find((r) => r.id === this.resumeId);
      if (row?.event) await this.open(row);
    }
  }
  close() {
    if (this.data.closed) return;
    this.abort.abort();
    this.data.close();
    clearInterval(this.watch);
    clearTimeout(this.saveTimer);
    this.formVersion++;
    sheet.close();
    sheet.replaceChildren();
    detail.hidden = true;
    detail.replaceChildren();
    for (const n of [controls, notice, stream]) n.replaceChildren();
    for (const n of ['#talk', '#all', '#more']) $(n).onclick = null;
    $('#talk').setAttribute('aria-pressed', 'true');
    $('#all').setAttribute('aria-pressed', 'false');
  }
  private status() {
    const messages = [...this.warnings, ...this.data.warnings];
    notice.replaceChildren();
    if (messages.length)
      notice.append(
        messages.join(' '),
        button('Retry', () => void this.refresh()),
      );
  }
  private async refresh() {
    if (this.busy || this.data.closed) return;
    this.busy = true;
    this.anchor();
    try {
      const filters = await this.data.load();
      if (!filters || this.data.closed) return;
      await this.data.followers(this.state.followers, this.state.baseline);
      if (this.state.audience === 'Wider Network') await this.data.network();
      if (this.data.closed) return;
      const first = !this.seen.size;
      if (this.data.baselineReady) this.state.baseline = true;
      this.reconcile(first);
      if (this.selected && !this.rows.some((r) => r.id === this.selected!.id))
        this.back();
      this.render();
      this.data.listen(
        filters,
        (e) => this.receive(e),
        () => {
          this.data.warnings.add('Live updates stopped.');
          this.status();
        },
      );
    } finally {
      this.busy = false;
    }
  }
  private receive(e: NostrEvent) {
    this.updates = this.updates
      .then(async () => {
        await this.data.enrich([e]);
        if (e.kind === 3)
          await this.data.followers(this.state.followers, this.state.baseline);
        if (this.data.closed) return;
        this.anchor();
        this.reconcile(false);
        if (
          this.rows.find((r) => r.id === e.id)?.conversation ||
          (!this.all && e.kind !== 3)
        )
          this.controls.toolbar();
        else this.render();
      })
      .catch(() => {
        if (!this.data.closed) {
          this.data.warnings.add('Some activity may be missing.');
          this.status();
        }
      });
  }
  private reconcile(first: boolean) {
    this.rows = this.data.rows(this.state.followers);
    for (const r of this.rows)
      if (!this.seen.has(r.id)) {
        if (!first && r.conversation && !this.state.read.includes(r.id))
          this.state.pending.push(r.id);
        this.seen.add(r.id);
        this.state.known.push(r.id);
      }
    void this.store.persist();
  }
  private anchor() {
    if (!stream.clientWidth || this.selected) return;
    const top = scroll().getBoundingClientRect().top;
    const row = [...stream.querySelectorAll<HTMLElement>('[data-id]')].find(
      (n) => n.getBoundingClientRect().bottom > top + 1,
    );
    if (row)
      this.state.anchors[this.scope] = {
        id: row.dataset.id!,
        offset: row.getBoundingClientRect().top - top,
      };
  }
  private restore() {
    const a = this.state.anchors[this.scope],
      pane = scroll();
    const target =
      a && stream.querySelector<HTMLElement>('[data-id="' + a.id + '"]');
    if (target)
      pane.scrollTop +=
        target.getBoundingClientRect().top -
        pane.getBoundingClientRect().top -
        a.offset;
    else pane.scrollTop = 0;
  }
  private switch(all: boolean, audience?: Audience) {
    this.anchor();
    this.all = all;
    this.state.all = all;
    if (audience) this.state.audience = audience;
    this.render();
    void this.store.persist();
  }
  private render() {
    this.review.pause();
    this.controls.toolbar();
    this.status();
    this.list.render();
    this.restore();
  }
  private reader(row: Row) {
    return reader(
      row,
      this.data,
      () => this.anchor(),
      () => this.selected?.id,
      (r) => this.open(r),
    );
  }
  private back() {
    const id = this.selected?.id;
    this.formVersion++;
    this.selected = undefined;
    this.state.selected = '';
    void this.store.persist();
    detail.hidden = true;
    detail.replaceChildren();
    this.render();
    stream
      .querySelector<HTMLElement>('[data-id="' + id + '"] .actions button')
      ?.focus({ preventScroll: true });
  }
  private async open(row: Row) {
    this.anchor();
    this.selected = row;
    this.state.selected = row.id;
    void this.store.persist();
    this.review.pause();
    const v = ++this.formVersion;
    detail.hidden = false;
    if (wide()) this.render();
    const header = el('header'),
      pane = el('div'),
      info = el('div'),
      form = el('div');
    pane.id = 'exchange';
    info.id = 'reader';
    form.id = 'editor';
    header.append(
      button('‹ ' + (this.all ? 'All' : 'Conversations'), () => this.back()),
      this.reader(row),
    );
    if (row.target) pane.append(this.view.source(row.target, 'full'));
    const question = el('article');
    question.tabIndex = -1;
    question.dataset.review = row.id;
    question.append(
      this.view.by(row, !this.state.read.includes(row.id)),
      select(row.text),
      info,
      form,
    );
    pane.append(question);
    detail.replaceChildren(header, pane);
    question.focus({ preventScroll: true });
    if (row.target) {
      const related = this.rows.filter(
        (r) =>
          !this.state.pending.includes(r.id) &&
          r.id !== row.id &&
          r.target?.id === row.target?.id &&
          r.event &&
          !r.group,
      );
      if (related.length)
        pane.append(
          el(
            'h3',
            '',
            'More on this ' + (row.target.kind === 30023 ? 'article' : 'post'),
          ),
        );
      for (const r of related.slice(0, 3)) {
        const preview = this.list.entry(r, true);
        delete preview.dataset.review;
        preview.querySelector('.ref')?.remove();
        pane.append(preview);
      }
    }
    if (row.missing) {
      form.append(
        el('div', 'message', 'Original unavailable. Retry from the inbox.'),
      );
      return;
    }
    try {
      const draft = await this.store.draft(row.id);
      if (v === this.formVersion) this.editor.show(form, row, draft);
    } catch {
      if (v === this.formVersion)
        form.append(
          el('div', 'message', 'Unable to check for an earlier send.'),
          button('Retry', () => void this.open(row)),
        );
    }
  }
}
