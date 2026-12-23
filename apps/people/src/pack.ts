import { common, type NostrEvent } from '@napplet/sdk';
import { runtimeHasDomain as has } from './domain-availability.js';
import type { Session } from './session.js';
import { address, difference, members, short, tag, title, type Subscription } from './model.js';
import { box, button, el, copyField, h, hint, problem, row } from './ui.js';
import { posts } from './browse.js';
export function tabs(
  s: Session,
  body: HTMLElement,
  keys: string[],
  list: () => HTMLElement,
  firstPosts = false,
) {
  const pane = box(''),
    tab = box('tabs');
  const show = (showPosts: boolean) => {
    a.setAttribute('aria-pressed', String(!showPosts));
    b.setAttribute('aria-pressed', String(showPosts));
    const dest = box('');
    pane.replaceChildren(dest);
    if (!showPosts) dest.append(list());
    else
      void posts(s, dest, keys).catch(() =>
        dest.append(
          hint('Posts unavailable.'),
          button('Retry', () => show(true)),
        ),
      );
  };
  const a = button('Members', () => show(false)),
    b = button('Recent posts', () => show(true));
  tab.append(...(firstPosts ? [b, a] : [a, b]));
  body.append(tab, pane);
  show(firstPosts);
}

export async function pack(s: Session, v: HTMLElement, e: NostrEvent) {
  const keys = members(e),
    id = address(e),
    name = title(e);
  const byline = hint('By ' + s.api.name(e.pubkey) + ' · ' + keys.length + ' people');
  if (!v.isConnected) return;
  const intro = box(
    'intro',
    s.media.picture(tag(e, 'image') || tag(e, 'picture'), '', 'banner'),
    el('h2', 'name', name),
    byline,
  );
  const content = box('directory');
  v.append(box('columns', intro, content));
  const sub = s.data.packs[id];
  if (s.me && e.kind === 39089) {
    const save = async () => {
      await s.book.edit((data) => {
        if (sub?.edition === e.id) delete data.packs[id];
        else data.packs[id] = { owner: e.pubkey, name, keys, edition: e.id, d: tag(e, 'd') };
      });
      s.repaint();
    };
    if (sub && sub.edition !== e.id)
      intro.append(
        row('Review pack updates', () => updates(s, e, sub), 'Changes need your approval'),
      );
    else
      intro.append(
        button(sub ? 'Unsubscribe' : 'Subscribe to changes', () => s.lock(save), 'text'),
      );
  }
  if (has('common'))
    intro.append(
      button(
        'Share pack',
        async () => {
          const ref = await common.encodeNip19({
            type: 'naddr',
            kind: e.kind,
            pubkey: e.pubkey,
            identifier: tag(e, 'd'),
          });
          if (ref.value) intro.append(copyField('Public pack address', ref.value));
          else throw problem('Reference unavailable.');
        },
        'text',
      ),
    );
  const choice = s.packChoices.get(e) ?? new Set<string>();
  s.packChoices.set(e, choice);
  intro.append(
    hint(
      (s.ready ? keys.filter((k) => s.followed.has(k)).length + ' already followed · ' : '') +
        'Edition ' +
        short(e.id),
    ),
  );
  tabs(s, content, keys, () => s.select(keys, false, e, 'follow', choice));
  await s.api.profiles([e.pubkey]);
  if (v.isConnected) byline.textContent = 'By ' + s.api.name(e.pubkey) + ' · ' + keys.length + ' people';
}
function updates(s: Session, e: NostrEvent, old: Subscription) {
  const keys = members(e);
  s.go('Updates', async (v) => {
    v.append(
      h('Pack updates'),
      hint('Nothing changes automatically. Choose additions or removals separately.'),
    );
    for (const remove of [false, true]) {
      const delta = remove ? difference(old.keys, keys) : difference(keys, old.keys);
      v.append(h((remove ? 'Removed' : 'Added') + ' · ' + delta.length));
      if (delta.length) v.append(s.select(delta, remove, e));
    }
    v.append(
      button(
        'Mark edition reviewed',
        () =>
          s.lock(async () => {
            await s.book.edit((d) => {
              d.packs[address(e)] = { ...old, keys, edition: e.id, name: title(e) };
            });
            s.back();
          }),
        'outline',
      ),
    );
  });
}
