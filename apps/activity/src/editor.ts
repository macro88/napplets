import { identity, outbox } from '@napplet/sdk';
import type { Data } from './data.js';
import { hex, replyTo, type Row } from './model.js';
import type { Store, Draft } from './store.js';
import { button, el, join, select, type View } from './view.js';

async function inboxes(recipient: string) {
  try {
    const plan = await outbox.resolveRelays({pubkey: recipient, direction: 'write'});
    if (!['nip65', 'cache'].includes(plan.source) || plan.missingAuthors?.length ||
        !plan.relays.length || plan.relays.length > 16 ||
        !plan.relays.every(url => typeof url === 'string' && url.startsWith('wss://'))) return;
    return [...new Set(plan.relays)].sort();
  } catch {
    // Missing diagnostics must never prevent an ordinary reviewed publication.
    return;
  }
}

export class ReplyEditor {
  private checking = new Set<string>();
  async check(row: Row) {
    if (!row.event || this.checking.has(row.id) || this.sending.has(row.id) || this.data.closed) return;
    this.checking.add(row.id);
    try {
      const draft = await this.store.draft(row.id);
      if (draft.status !== 'pending' || !hex(draft.id) || !draft.inboxes?.length ||
          this.data.closed || await identity.getPublicKey() !== this.data.me || this.data.closed) return;
      const relays = await inboxes(row.actor);
      if (!relays || JSON.stringify(relays) !== JSON.stringify(draft.inboxes) || this.data.closed) return;
      const read = await outbox.getEvent(draft.id, {author: this.data.me, relays, timeoutMs: 5000});
      const event = read.result?.event;
      const sources = read.result?.sidecar?.relayHints;
      const expected = replyTo(row.event, draft.text);
      if (read.error || read.incomplete || !event || event.id !== draft.id ||
          event.pubkey !== this.data.me || event.created_at !== draft.created_at ||
          event.content !== draft.text || event.kind !== expected.kind ||
          JSON.stringify(event.tags) !== JSON.stringify(expected.tags) ||
          !Array.isArray(sources) || !relays.every(relay => sources.includes(relay)) ||
          this.data.closed || await identity.getPublicKey() !== this.data.me || this.data.closed) return;
      const published = await this.store.confirm(row.id, draft, () => !this.data.closed);
      const editor = document.querySelector<HTMLElement>('#editor');
      if (editor && published && this.selected() === row.id) this.show(editor, row, published);
    } catch {
      // A missing receipt or permission never permits a second submission.
    } finally {
      this.checking.delete(row.id);
    }
  }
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
      const receipt = el('div', 'card receipt');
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
        if (draft.id) {
          receipt.append(select(draft.id, 'meta'));
          if (draft.inboxes?.length) {
            receipt.append(button('Check delivery', () => void this.check(row)));
            void this.check(row);
          }
        }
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
    const form = el('form', 'card'),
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
      const routes = await inboxes(row.actor);
      if (this.data.closed) return;
      const template = replyTo(row.event!, text);
      if (routes) {
        pending.inboxes = routes;
        pending.created_at = template.created_at;
      }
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
