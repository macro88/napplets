import type { Data } from './data.js';
import type { Store, Audience } from './store.js';
import type { Row } from './model.js';
import { el, button, join } from './view.js';

const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
const stream = $('#stream'),
  controls = $('#controls'),
  sheet = $<HTMLDialogElement>('dialog');
type Actions = {
  visible(): Row[];
  switch(all: boolean, name: Audience): void;
  mark(ids: string[]): void;
  anchor(): void;
  refresh(): Promise<void>;
  render(): void;
};
export class Controls {
  constructor(
    private data: Data,
    private store: Store,
    private actions: Actions,
  ) {}
  private get scope() {
    return this.store.state.all ? 'All' : this.store.state.audience;
  }
  menu() {
    const action = this.store.state.all
      ? 'Mark all as read'
      : 'Mark all conversations as read' +
        (this.scope === 'Everyone' ? '' : ' · ' + this.scope);
    sheet.replaceChildren(
      button(
        action,
        () => {
          sheet.close();
          this.actions.mark(this.actions.visible().map((r) => r.id));
          this.actions.anchor();
          this.actions.render();
        },
        'option',
      ),
      button(
        'Refresh',
        () => {
          sheet.close();
          void this.actions.refresh();
        },
        'option',
      ),
      button('Cancel', () => sheet.close(), 'option'),
    );
    sheet.showModal();
  }
  private audience() {
    sheet.replaceChildren(el('h3', 'screen-title', 'Who appears in Conversations'));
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
          if (!this.data.closed) this.actions.switch(false, name);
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
  toolbar() {
    $('#talk').setAttribute('aria-pressed', String(!this.store.state.all));
    $('#all').setAttribute('aria-pressed', String(this.store.state.all));
    const pending = this.actions
      .visible()
      .filter((r) => this.store.state.pending.includes(r.id));
    controls.replaceChildren();
    if (!this.store.state.all)
      controls.append(button(this.scope + ' ⌄', () => this.audience()));
    else
      controls.append(
        el('h3', 'screen-title', 'All activity'),
        button('✓✓  Mark all as read', () => {
          this.actions.mark(this.actions.visible().map((r) => r.id));
          this.actions.anchor();
          this.actions.render();
        }),
      );
    const cue = el('div', 'tabular');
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
            this.store.state.pending = this.store.state.pending.filter(
              (id) => !ids.has(id),
            );
            this.actions.render();
            const target = stream.querySelector<HTMLElement>(
              '[data-id="' + pending.at(-1)!.id + '"]',
            );
            target?.focus({ preventScroll: true });
            target?.scrollIntoView({ block: 'start' });
            this.actions.anchor();
            void this.store.persist();
          },
          'secondary',
        ),
      );
    }
    controls.append(cue);
  }
}
