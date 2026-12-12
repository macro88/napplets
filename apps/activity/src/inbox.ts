import { identity, intent, outbox, type NostrEvent } from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability.js';
import { Data } from './data.js';
import { Store, type Audience, type Draft } from './store.js';
import { hex, replyTo, type Row } from './model.js';
import { View, el, button, icon, join, select, when } from './view.js';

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
  private expanded = new Map<string, number>();
  private warnings = new Set<string>();
  private abort = new AbortController();
  private dwell = new Map<string, number>();
  private lastScroll = 0;
  private watch = 0;
  private saveTimer = 0;
  private resumeId?: string;
  private updates = Promise.resolve();
  private formVersion = 0;
  private sending = new Set<string>();
  private seen = new Set<string>();
  constructor(private me: string) {
    this.data = new Data(me);
    this.view = new View(this.data);
    this.store = new Store(me, (message) => {
      if (!this.data.closed) {
        this.warnings.add(message);
        this.status();
      }
    });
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
    $('#more').onclick = () => this.menu();
    document.addEventListener(
      'scroll',
      () => {
        this.lastScroll = performance.now();
        this.dwell.clear();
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
        this.dwell.clear();
        if (!document.hidden) void this.refresh();
      },
      { signal },
    );
    window.addEventListener('online', () => void this.refresh(), { signal });
    window.addEventListener('blur', () => this.dwell.clear(), { signal });
    await this.refresh();
    if (!signal.aborted) {
      this.watch = window.setInterval(() => this.review(), 200);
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
          this.toolbar();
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
  private menu() {
    const action = this.all
      ? 'Mark all as read'
      : 'Mark all conversations as read' +
        (this.scope === 'Everyone' ? '' : ' · ' + this.scope);
    sheet.replaceChildren(
      button(
        action,
        () => {
          sheet.close();
          this.mark(this.rows.filter((r) => this.eligible(r)).map((r) => r.id));
          this.anchor();
          this.render();
        },
        'option',
      ),
      button(
        'Refresh',
        () => {
          sheet.close();
          void this.refresh();
        },
        'option',
      ),
      button('Cancel', () => sheet.close(), 'option'),
    );
    sheet.showModal();
  }
  private audience() {
    sheet.replaceChildren(el('h3', '', 'Who appears in Conversations'));
    const options: Record<Audience, string> = {
      Everyone: 'All public conversations addressed to you.',
      Following: 'People you follow.',
      'Wider Network': 'People you follow and people they follow.',
    };
    for (const name of Object.keys(options) as Audience[]) {
      const option = button(
        '',
        async () => {
          sheet.close();
          if (name === 'Wider Network' && !this.data.wider)
            await this.data.network();
          if (!this.data.closed) this.switch(false, name);
        },
        'option',
      );
      option.disabled = name !== 'Everyone' && !this.data.follows;
      option.append(
        join(
          el('strong', '', name),
          el(
            'small',
            '',
            option.disabled ? 'Following unavailable' : options[name],
          ),
        ),
        this.scope === name ? '✓' : '',
      );
      sheet.append(option);
    }
    sheet.append(button('Cancel', () => sheet.close(), 'option'));
    sheet.showModal();
  }
  private toolbar() {
    $('#talk').setAttribute('aria-pressed', String(!this.all));
    $('#all').setAttribute('aria-pressed', String(this.all));
    const pending = this.rows.filter(
      (r) => this.eligible(r) && this.state.pending.includes(r.id),
    );
    controls.replaceChildren();
    if (!this.all)
      controls.append(button(this.scope + ' ⌄', () => this.audience()));
    else
      controls.append(
        el('h3', '', 'All activity'),
        button('✓✓  Mark all as read', () => {
          this.mark(this.rows.map((r) => r.id));
          this.anchor();
          this.render();
        }),
      );
    const cue = el('div');
    cue.id = 'cue';
    cue.setAttribute('aria-live', 'polite');
    if (pending.length) {
      const replies = pending.every(
        (r) =>
          r.reason.startsWith('Replied') || r.reason.startsWith('Commented'),
      );
      const label = replies ? 'reply' : 'conversation';
      cue.append(
        button(
          '↑ ' +
            pending.length +
            ' new ' +
            (pending.length === 1
              ? label
              : replies
                ? 'replies'
                : 'conversations'),
          () => {
            const ids = new Set(pending.map((r) => r.id));
            this.state.pending = this.state.pending.filter(
              (id) => !ids.has(id),
            );
            this.render();
            const target = stream.querySelector<HTMLElement>(
              '[data-id="' + pending.at(-1)!.id + '"]',
            );
            target?.focus({ preventScroll: true });
            target?.scrollIntoView({ block: 'start' });
            this.anchor();
            void this.store.persist();
          },
        ),
      );
    }
    controls.append(cue);
  }
  private mark(ids: string[]) {
    const batch = new Set(ids);
    this.state.read.push(...ids);
    this.state.pending = this.state.pending.filter((id) => !batch.has(id));
    for (const id of batch) {
      this.dwell.delete(id);
      document
        .querySelectorAll('[data-review="' + id + '"] .new')
        .forEach((n) => n.remove());
    }
    void this.store.persist();
  }
  private review() {
    if (
      document.hidden ||
      sheet.open ||
      !document.hasFocus() ||
      performance.now() - this.lastScroll < 180
    ) {
      this.dwell.clear();
      return;
    }
    const pane = this.selected
        ? $('#exchange').clientHeight &&
          getComputedStyle($('#exchange')).overflowY !== 'visible'
          ? $('#exchange')
          : detail
        : scroll(),
      rect = pane.getBoundingClientRect(),
      now = performance.now(),
      read: string[] = [];
    for (const n of pane.querySelectorAll<HTMLElement>('[data-review]')) {
      const id = n.dataset.review!;
      if (this.state.read.includes(id)) continue;
      const box = n.getBoundingClientRect(),
        body = (n.querySelector('p') || n).getBoundingClientRect();
      if (
        box.top < rect.top - 2 ||
        body.top + Math.min(body.height / 2, rect.height / 3) > rect.bottom ||
        !box.width
      ) {
        this.dwell.delete(id);
        continue;
      }
      if (!this.dwell.has(id)) this.dwell.set(id, now);
      else if (now - this.dwell.get(id)! >= 1500) read.push(id);
    }
    if (read.length) this.mark(read);
  }
  private render() {
    this.dwell.clear();
    this.toolbar();
    this.status();
    const shown = this.rows.filter(
      (r) => this.eligible(r) && !this.state.pending.includes(r.id),
    );
    const groups = new Map<string, Row[]>(),
      targets = new Set<string>();
    for (const r of shown)
      if (r.group) {
        const key = r.group + r.target!.id;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(r);
      }
    stream.replaceChildren();
    for (const row of shown) {
      const id = row.target?.id,
        duplicate = id && targets.has(id);
      if (id) targets.add(id);
      if (row.group) {
        const key = row.group + id,
          members = groups.get(key)!;
        if (row === members[0])
          stream.append(this.group(key, members, !!duplicate));
      } else stream.append(this.entry(row, !!duplicate));
    }
    if (!shown.length)
      stream.append(
        el(
          'div',
          'empty',
          this.data.warnings.size
            ? 'No matching activity loaded.'
            : this.all
              ? 'No public activity found on the relays checked.'
              : 'No conversations found in this view.',
        ),
      );
    this.restore();
  }
  private entry(r: Row, short: boolean) {
    const item = el('article', this.selected?.id === r.id ? 'selected' : '');
    item.dataset.id = r.id;
    item.dataset.review = r.id;
    item.tabIndex = -1;
    item.append(this.view.by(r, !this.state.read.includes(r.id)));
    if (r.text) item.append(select(r.text));
    if (r.missing)
      item.append(
        el('div', 'ref', 'Original unavailable'),
        button('Retry', () => void this.refresh()),
      );
    if (r.target)
      item.append(this.view.source(r.target, short ? 'short' : 'compact'));
    if (r.event) {
      const actions = el('div', 'actions');
      const reply = button(
        r.missing ? 'View context' : 'Reply',
        () => void this.open(r),
      );
      reply.prepend(icon('reply'));
      reply.setAttribute(
        'aria-label',
        (r.missing ? 'View context for ' : 'Reply to ') +
          this.data.name(r.actor),
      );
      actions.append(reply, this.reader(r));
      item.append(actions);
    }
    return item;
  }
  private group(key: string, rows: Row[], duplicate: boolean) {
    const row = rows[0],
      n = el('div', 'bundle'),
      limit = this.expanded.get(key) ?? 0;
    n.dataset.id = row.id;
    if (!duplicate) n.append(this.view.source(row.target!, 'compact'));
    else
      n.append(
        el('small', '', row.target!.content.slice(0, 45) || 'Same post'),
      );
    const count = new Set(rows.map((r) => r.actor)).size;
    const toggle = button(
      '',
      () => {
        this.anchor();
        this.expanded.set(key, limit ? 0 : 3);
        this.render();
        stream
          .querySelector<HTMLElement>('[data-id="' + row.id + '"] .group')
          ?.focus({ preventScroll: true });
      },
      'group',
    );
    toggle.setAttribute('aria-expanded', String(!!limit));
    toggle.append(
      icon(row.group === 'reacted' ? 'heart' : 'repost'),
      join(
        this.data.name(row.actor) +
          (count > 1
            ? ' and ' + (count - 1) + (count === 2 ? ' other' : ' others')
            : '') +
          ' ' +
          row.group,
      ),
      limit ? '⌃' : '⌄',
    );
    n.append(toggle);
    if (limit) {
      const list = el('div', 'people');
      for (const r of rows.slice(0, limit)) {
        const person = el('div', 'person');
        person.dataset.review = r.id;
        const who = el('strong', '', this.data.name(r.actor));
        who.title = r.actor;
        person.append(
          this.view.avatar(r.actor),
          who,
          el('small', '', r.actor.slice(-5)),
          r.group === 'reacted' ? r.text || '+' : '',
          when(r.time),
        );
        if (!this.state.read.includes(r.id))
          person.append(el('span', 'new', 'New'));
        list.append(person);
      }
      if (rows.length > limit)
        list.append(
          button(
            'View all ' +
              rows.length +
              (row.group === 'reacted' ? ' reactions' : ' reposts'),
            () => {
              this.anchor();
              this.expanded.set(key, rows.length);
              this.render();
            },
          ),
        );
      n.append(list);
    }
    return n;
  }
  private reader(row: Row) {
    const action = button('Open thread', async () => {
      this.anchor();
      let response;
      if (runtimeHasDomain('intent'))
        try {
          const readers = await intent.available('note');
          const supportsTarget =
            readers.available &&
            readers.archetype === 'note' &&
            readers.candidates.some((c) =>
              c.contracts?.some(
                (t) =>
                  t.convention === 'napplet:note/open' &&
                  t.params.length === 1 &&
                  t.params[0] === 'target',
              ),
            );
          if (supportsTarget && !this.data.closed && action.isConnected)
            response = await intent.open('napplet:note/open', {
              payload: { target: { type: 'event', id: row.id } },
            });
        } catch {
          /* The inline exchange remains usable. */
        }
      if (this.data.closed || response?.ok || !action.isConnected) return;
      if (this.selected?.id !== row.id) await this.open(row);
      if (this.selected?.id === row.id && !this.data.closed) {
        const info = $('#reader');
        info.className = 'message';
        info.replaceChildren(
          'No compatible reader opened. You can reply here.',
          select(row.id, 'meta'),
        );
      }
    });
    action.append(icon('open'));
    return action;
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
    this.dwell.clear();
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
        const preview = this.entry(r, true);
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
      if (v === this.formVersion) this.composer(form, row, draft);
    } catch {
      if (v === this.formVersion)
        form.append(
          el('div', 'message', 'Unable to check for an earlier send.'),
          button('Retry', () => void this.open(row)),
        );
    }
  }
  private composer(
    container: HTMLElement,
    row: Row,
    draft: Draft,
    message = '',
  ) {
    if (this.data.closed || this.selected?.id !== row.id) return;
    const name = this.data.name(row.actor);
    if (draft.status) {
      const receipt = el('div', 'receipt');
      receipt.append(
        el(
          'strong',
          '',
          draft.status === 'published'
            ? '✓ Published'
            : this.sending.has(row.id)
              ? 'Waiting for shell review…'
              : 'Delivery unconfirmed',
        ),
        select(draft.text),
      );
      if (draft.status === 'pending' && !this.sending.has(row.id)) {
        receipt.append(
          el(
            'small',
            '',
            'Check your shell for delivery status. Sending again could create a duplicate.',
          ),
        );
        if (draft.id) receipt.append(select(draft.id, 'meta'));
      }
      if (draft.status === 'published')
        receipt.append(
          button('Write another reply', () => {
            void this.store.write(row.id, { text: '' });
            this.composer(container, row, { text: '' });
          }),
        );
      container.replaceChildren(receipt);
      return;
    }
    const form = el('form'),
      top = el('div', 'line'),
      input = el('textarea'),
      footer = el('div', 'compose');
    top.append(
      join(el('strong', '', 'Reply to ' + name)),
      el('small', '', message || (draft.text ? 'Draft restored' : '')),
    );
    input.value = draft.text;
    input.setAttribute('aria-label', 'Replying to ' + name);
    input.placeholder = 'Write a public reply…';
    input.maxLength = 4000;
    const send = button(
      'Send reply ↑',
      () => void this.send(row, input.value, container),
      'primary',
    );
    send.disabled = !input.value.trim();
    input.oninput = () => {
      send.disabled = !input.value.trim();
      void this.store.write(row.id, { text: input.value });
    };
    footer.append(
      this.view.avatar(this.me),
      join(
        el('strong', '', this.data.name(this.me)),
        el('div', 'meta', 'Public reply'),
      ),
      send,
    );
    form.append(top, input, footer);
    form.onsubmit = (e) => e.preventDefault();
    container.replaceChildren(form);
  }
  private async send(row: Row, text: string, container: HTMLElement) {
    if (this.sending.has(row.id) || !text.trim() || this.data.closed) return;
    this.sending.add(row.id);
    const pending: Draft = { text, status: 'pending' };
    this.composer(container, row, pending);
    let result: Draft = { text },
      message = 'Draft kept';
    try {
      const template = replyTo(row.event!, text);
      if (!(await this.store.write(row.id, pending)))
        throw Error('Storage unavailable');
      if (
        this.data.closed ||
        (await identity.getPublicKey()) !== this.me ||
        this.data.closed
      )
        throw Error('Account changed');
      result = pending;
      const receipt = await outbox.publish(template, {
        toInboxes: [row.actor],
      });
      const id = receipt.eventId || receipt.event?.id;
      if (hex(id)) result = { ...pending, id };
      if (
        receipt.ok &&
        hex(id) &&
        (!receipt.event ||
          (receipt.event.pubkey === this.me &&
            receipt.event.id === id &&
            receipt.event.content === text &&
            receipt.event.kind === template.kind &&
            JSON.stringify(receipt.event.tags) ===
              JSON.stringify(template.tags)))
      )
        result = { text, status: 'published', id };
      else if (
        !receipt.ok &&
        !id &&
        /^(user-denied|approval denied|user-cancelled|cancelled|declined|signing declined|required inbox unavailable|no relay accepted the event)$/i.test(
          receipt.error ?? '',
        )
      ) {
        result = { text };
        if (receipt.error === 'no relay accepted the event')
          message = 'Rejected · Draft kept';
        if (receipt.error === 'required inbox unavailable')
          message = 'Inbox unavailable · Draft kept';
      }
    } catch {
      if (!result.status) message = 'Could not send · Draft kept';
    }
    await this.store.write(row.id, result);
    this.sending.delete(row.id);
    if (!this.data.closed && this.selected?.id === row.id)
      this.composer($('#editor'), row, result, message);
  }
}
