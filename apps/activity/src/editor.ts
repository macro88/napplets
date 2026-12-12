import { identity, outbox } from '@napplet/sdk';
import type { Data } from './data.js';
import { hex, replyTo, type Row } from './model.js';
import type { Store, Draft } from './store.js';
import { button, el, join, select, type View } from './view.js';

export class ReplyEditor {
  private sending = new Set<string>();
  constructor(
    private data: Data,
    private view: View,
    private store: Store,
    private selected: () => string | undefined,
  ) {}
  show(container: HTMLElement, row: Row, draft: Draft, message = '') {
    if (this.data.closed || this.selected() !== row.id) return;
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
            this.show(container, row, { text: '' });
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
      this.view.avatar(this.data.me),
      join(
        el('strong', '', this.data.name(this.data.me)),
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
    this.show(container, row, pending);
    let result: Draft = { text },
      message = 'Draft kept';
    try {
      const template = replyTo(row.event!, text);
      if (!(await this.store.write(row.id, pending)))
        throw Error('Storage unavailable');
      if (
        this.data.closed ||
        (await identity.getPublicKey()) !== this.data.me ||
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
          (receipt.event.pubkey === this.data.me &&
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
    if (!this.data.closed && this.selected() === row.id)
      this.show(
        document.querySelector<HTMLElement>('#editor')!,
        row,
        result,
        message,
      );
  }
}
