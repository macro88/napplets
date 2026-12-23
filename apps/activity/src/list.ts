import type { Data } from './data.js';
import type { Store } from './store.js';
import type { Row } from './model.js';
import { el, select, button, icon, join, when, type View } from './view.js';

const stream = document.querySelector<HTMLElement>('#stream')!;
type Actions = {
  visible(): Row[];
  selected(): string | undefined;
  open(row: Row): Promise<void>;
  reader(row: Row): HTMLButtonElement;
  render(): void;
  anchor(): void;
  refresh(): Promise<void>;
};
export class ActivityList {
  private expanded = new Map<string, number>();
  constructor(
    private data: Data,
    private view: View,
    private store: Store,
    private actions: Actions,
  ) {}
  render() {
    const shown = this.actions.visible();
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
            : this.store.state.all
              ? 'No public activity found on the relays checked.'
              : 'No conversations found in this view.',
        ),
      );
  }
  entry(r: Row, short: boolean) {
    const item = el(
      'article',
      this.actions.selected() === r.id ? 'note selected' : 'note',
    );
    item.dataset.id = r.id;
    item.dataset.review = r.id;
    item.tabIndex = -1;
    item.append(this.view.by(r, !this.store.state.read.includes(r.id)));
    if (r.text) item.append(select(r.text));
    if (r.missing)
      item.append(
        el('div', 'ref', 'Original unavailable'),
        button('Retry', () => void this.actions.refresh()),
      );
    if (r.target)
      item.append(this.view.source(r.target, short ? 'short' : 'compact'));
    if (r.event) {
      const actions = el('div', 'actions');
      const reply = button(
        r.missing ? 'View context' : 'Reply',
        () => void this.actions.open(r),
      );
      reply.prepend(icon('reply'));
      reply.setAttribute(
        'aria-label',
        (r.missing ? 'View context for ' : 'Reply to ') +
          this.data.name(r.actor),
      );
      actions.append(reply, this.actions.reader(r));
      item.append(actions);
    }
    return item;
  }
  private group(key: string, rows: Row[], duplicate: boolean) {
    const row = rows[0],
      n = el('div', 'note bundle'),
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
        this.actions.anchor();
        this.expanded.set(key, limit ? 0 : 3);
        this.actions.render();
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
        if (!this.store.state.read.includes(r.id))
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
              this.actions.anchor();
              this.expanded.set(key, rows.length);
              this.actions.render();
            },
          ),
        );
      n.append(list);
    }
    return n;
  }
}
