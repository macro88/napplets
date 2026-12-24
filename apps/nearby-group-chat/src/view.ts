import type { Chat } from './chat.ts';
import { cleanName, type Bubble, type Room } from './host.ts';
import {
  action,
  badge,
  clock,
  dayLabel,
  el,
  icon,
  moment,
  presence,
  rowFor,
} from './components.ts';

export class View {
  private lists = el('section', 'sidebar');
  private detail = el('section', 'conversation');
  private rows = el('div', 'room-list');
  private thread = el('div', 'thread');
  private header = el('header', 'room-head');
  private form = el('form', 'composer');
  private input = el('textarea');
  private send = el('button', 'primary send');
  private footer = el('div', 'footnote');
  private banner = el('div', 'warning');
  private search = el('input', 'search');
  private add = action('New room', () => this.create(), 'plus');
  private drafts = new Map<string, string>();
  private lastRoom = '';
  private signature = '';
  private sending = false;
  private initialWide = true;
  private dialog = el('dialog');
  private viewError = '';
  private wide = matchMedia('(min-width: 720px)');
  constructor(
    private root: HTMLElement,
    readonly chat: Chat,
  ) {
    const top = el('header', 'list-head');
    const tools = el('div', 'tools');
    const find = action(
      'Find a room',
      () => {
        this.search.hidden = !this.search.hidden;
        if (this.search.hidden) {
          this.search.value = '';
          this.render();
        } else this.search.focus();
      },
      'search',
    );
    tools.append(find, this.add);
    top.append(el('h1', 'screen-title', 'Chats'), tools);
    this.search.hidden = true;
    this.search.placeholder = 'Find a room';
    this.search.type = 'search';
    this.search.setAttribute('aria-label', 'Find a room');
    this.search.oninput = () => this.render();
    this.lists.append(top, this.search, this.rows);
    this.lists.setAttribute('aria-label', 'Rooms');
    this.thread.setAttribute('role', 'log');
    this.thread.setAttribute('aria-label', 'Messages');
    this.input.rows = 1;
    this.input.placeholder = 'Message the room';
    this.input.setAttribute('aria-label', 'Message');
    this.input.oninput = () => {
      this.drafts.set(this.chat.selected, this.input.value);
      this.syncSend();
    };
    this.send.type = 'button';
    this.send.onclick = () => void this.submit();
    this.send.setAttribute('aria-label', 'Send message');
    this.send.append(icon('send'));
    this.form.append(this.input, this.send);
    this.form.onsubmit = (e) => {
      e.preventDefault();
      void this.submit();
    };
    this.footer.setAttribute('role', 'status');
    this.banner.setAttribute('role', 'status');
    this.detail.append(this.header, this.thread, this.footer, this.form);
    this.root.replaceChildren(this.banner, this.lists, this.detail, this.dialog);
    this.wide.addEventListener('change', this.onResize);
  }
  private onResize = () => {
    this.initialWide = true;
    this.render();
  };
  close() {
    this.wide.removeEventListener('change', this.onResize);
    this.dialog.close();
  }
  private syncSend() {
    this.send.disabled = this.sending || !this.input.value.trim() || !this.chat.ready;
  }
  private enter(id: string) {
    this.viewError = '';
    this.chat.open(id);
  }
  private async submit() {
    const id = this.chat.selected,
      text = this.input.value;
    if (!id || this.sending || !text.trim()) return;
    this.sending = true;
    this.viewError = '';
    this.syncSend();
    try {
      await this.chat.enqueue(id, text);
      if (this.drafts.get(id) === text) this.drafts.delete(id);
      if (this.chat.selected === id && this.input.value === text) this.input.value = '';
    } catch (e) {
      this.viewError =
        e instanceof Error && e.message.startsWith('Write a message')
          ? e.message
          : 'Could not save this message. Your text is still here.';
    } finally {
      this.sending = false;
      this.render();
    }
  }
  private sheet(title: string) {
    const heading = el('header', 'sheet-head');
    const h = el('h2', 'screen-title', title);
    h.id = 'sheet-title';
    heading.append(
      h,
      action('Close', () => this.dialog.close(), 'close'),
    );
    this.dialog.setAttribute('aria-labelledby', 'sheet-title');
    this.dialog.replaceChildren(heading);
    return this.dialog;
  }
  private create() {
    const dialog = this.sheet('New room'),
      form = el('form', 'create'),
      label = el('label', '', 'Room name'),
      field = el('input');
    field.required = true;
    field.maxLength = 64;
    field.placeholder = 'e.g. Physics';
    label.append(field);
    const submit = el('button', 'primary', 'Create room'),
      status = el('p', 'sheet-note');
    status.setAttribute('role', 'status');
    form.append(label, submit, status);
    dialog.append(form);
    dialog.showModal();
    field.focus();
    submit.type = 'button';
    const createRoom = async () => {
      const name = field.value.trim();
      if (!name) return;
      submit.disabled = true;
      status.textContent = '';
      try {
        const room = await this.chat.host.neighbor.create({ name, autoAccept: false });
        await this.chat.refresh();
        if (!this.chat.active) return;
        dialog.close();
        if (this.chat.room(room.id)) this.enter(room.id);
      } catch {
        status.textContent = 'The room was not created. You can try again.';
      } finally {
        submit.disabled = false;
      }
    };
    submit.onclick = () => void createRoom();
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!submit.disabled) void createRoom();
    };
  }
  private details(room: Room) {
    const dialog = this.sheet(room.name);
    dialog.append(
      presence(room),
      el('p', 'sheet-note', 'People can forward messages outside this room.'),
    );
    if (this.chat.features.has('invite') && room.offer) {
      const status = el('p', 'sheet-note');
      status.setAttribute('role', 'status');
      const invite = action('Invite people', async () => {
        invite.disabled = true;
        try {
          const result = await this.chat.host.neighbor.invite(room.id);
          status.textContent =
            result.status === 'sent' ? 'Invitation sent.' : 'Invitation cancelled.';
        } catch {
          status.textContent = 'Could not invite anyone. Check Nearby in your shell.';
        } finally {
          invite.disabled = false;
        }
      });
      invite.className = 'primary';
      dialog.append(invite, status);
    }
    dialog.showModal();
  }
  render() {
    if (!this.chat.active) return;
    const { rooms, selected } = this.chat;
    if (this.wide.matches && this.initialWide && rooms.length && !selected) {
      this.initialWide = false;
      this.enter(rooms[0]!.id);
      return;
    }
    this.add.hidden = !this.chat.features.has('create');
    this.root.classList.toggle('inside', !!selected);
    this.banner.replaceChildren();
    this.banner.hidden = !this.chat.notice;
    if (this.chat.notice)
      this.banner.append(
        el('span', '', this.chat.notice),
        action('Refresh', () => void this.chat.refresh()),
      );
    const focused = this.rows.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.room
      : undefined;
    const query = this.search.value.trim().toLowerCase();
    const visible = rooms.filter((r) => r.name.toLowerCase().includes(query));
    const sorted = visible
      .map((room, i) => ({ room, i, time: this.chat.messages(room.id).at(-1)?.time ?? 0 }))
      .sort((a, b) => b.time - a.time || a.i - b.i);
    this.rows.replaceChildren(
      ...sorted.map(({ room }) => rowFor(this.chat, room, () => this.enter(room.id))),
    );
    if (focused)
      for (const child of this.rows.children)
        if ((child as HTMLElement).dataset.room === focused)
          (child as HTMLElement).focus({ preventScroll: true });
    if (!visible.length)
      this.rows.append(
        el(
          'p',
          'empty',
          query
            ? 'No matching rooms.'
            : this.chat.ready
              ? 'Create a room or join one in your shell’s Nearby settings.'
              : 'Loading rooms…',
        ),
      );
    const room = this.chat.room();
    const switched = this.lastRoom !== selected;
    if (switched) {
      this.lastRoom = selected;
      this.viewError = '';
      this.input.value = this.drafts.get(selected) ?? '';
      this.signature = '';
    }
    this.header.replaceChildren();
    this.form.hidden = !room;
    this.footer.hidden = !room;
    if (!room) {
      this.thread.replaceChildren(el('p', 'empty', 'Choose a room to see its messages.'));
      return;
    }
    const title = el('div', 'room-title');
    title.append(el('h2', '', room.name), presence(room));
    const back = action(
      'Back to chats',
      () => {
        this.initialWide = false;
        this.enter('');
      },
      'back',
    );
    back.classList.add('back');
    this.header.append(
      back,
      badge(room),
      title,
      action('Room details', () => this.details(room), 'info'),
    );
    this.footer.replaceChildren();
    const note = this.viewError || this.chat.readNotice;
    if (note) {
      this.footer.append(el('span', '', note));
      if (!this.viewError) this.footer.append(action('Reconnect', () => this.enter(room.id)));
    }
    this.footer.hidden = !note;
    this.syncSend();
    const msgs = this.chat.messages(room.id),
      signature = JSON.stringify(msgs);
    if (signature === this.signature) return;
    this.signature = signature;
    const nearEnd =
      this.thread.scrollHeight - this.thread.scrollTop - this.thread.clientHeight < 72;
    const previous = this.thread.scrollTop;
    this.thread.replaceChildren();
    if (!msgs.length)
      this.thread.append(el('p', 'empty', 'No messages here yet. Start the conversation.'));
    let day = '',
      author = '';
    for (const m of msgs) {
      const dateKey = moment(m.time).toDateString();
      if (day !== dateKey) {
        this.thread.append(el('div', 'date', dayLabel(m.time)));
        day = dateKey;
        author = '';
      }
      this.thread.append(this.message(m, author !== m.author));
      author = m.author;
    }
    this.thread.scrollTop = switched || nearEnd ? this.thread.scrollHeight : previous;
  }
  private message(m: Bubble, first: boolean) {
    const own = m.author === this.chat.author,
      line = el('article', 'chat-message ' + (own ? 'own' : 'other') + (first ? ' first' : ''));
    if (first && !own) {
      const by = el('strong', 'byline', cleanName(m.name));
      by.title = m.author;
      line.append(by);
    }
    line.append(el('p', 'bubble', m.text));
    const time = el('time', '', clock.format(moment(m.time)));
    time.dateTime = moment(m.time).toISOString();
    const meta = el('div', 'meta');
    meta.append(time);
    const labels = {
      waiting: 'Waiting for a connection',
      sending: 'Sending…',
      unknown: 'Send unconfirmed',
      held: 'Not sent',
      sent: 'Sent',
    };
    if (own && m.status) meta.append(el('span', 'delivery', labels[m.status]));
    if (m.token && (m.status === 'unknown' || m.status === 'held')) {
      const retry = action(
        'Retry',
        () =>
          void this.chat.retry(m.token!).catch(() => {
            this.viewError = 'Could not save the retry.';
            this.render();
          }),
      );
      meta.append(retry);
    }
    line.append(meta);
    return line;
  }
}
