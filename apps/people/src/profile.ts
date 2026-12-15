import { common, link, intent, lists } from '@napplet/sdk';
import { runtimeHasDomain as has } from './domain-availability.js';
import type { Session } from './session.js';
import { address, members, winners, title } from './model.js';
import { pack } from './pack.js';
import { editContact, addToGroups } from './groups.js';
import { connections, posts, showKeys } from './browse.js';
import { button, el, box, h, hint, message, row, actions, copyField, problem } from './ui.js';
function publicActions(s: Session, k: string) {
  const options = el('details');
  options.append(el('summary', '', 'Public key and actions'), copyField('Public key', k));
  if (has('common'))
    options.append(
      button(
        'Show npub',
        async () => {
          const result = await common.encodeNip19({ type: 'npub', hex: k });
          if (result.value) options.append(copyField('Share this npub', result.value));
        },
        'text',
      ),
    );
  if (s.me && k !== s.me) {
    if (s.kinds.includes(10000))
      options.append(
        button(
          'Review public mute',
          () =>
            s.go('Mute', (w) => {
              w.append(
                h('Mute ' + s.api.name(k) + '?'),
                hint('This adds their public key to your public mute list.'),
                button(
                  'Continue to approval',
                  () =>
                    s.lock(async () => {
                      await s.api.guard();
                      const r = await lists.add(
                        { kind: 10000 },
                        [{ itemType: 'pubkey', value: k, visibility: 'public' }],
                        { create: true },
                      );
                      s.api.check();
                      if (!r.ok) throw problem('Mute not confirmed.');
                      s.back();
                      message('Muted.');
                    }),
                  'primary',
                ),
              );
            }),
          'text',
        ),
      );
    if (has('common'))
      options.append(
        button(
          'Report',
          () =>
            s.go('Report', (w) => {
              w.append(
                h('Report ' + s.api.name(k)),
                hint('Reports are public. Choose a reason to request shell approval.'),
              );
              for (const reason of ['spam', 'impersonation', 'other'] as const)
                w.append(
                  row(reason, () =>
                    s.lock(async () => {
                      await s.api.guard();
                      const r = await common.report({ type: 'pubkey', pubkey: k }, reason, '');
                      s.api.check();
                      if (!r.ok) throw problem('Report not confirmed.');
                      s.back();
                      message('Report sent.');
                    }),
                  ),
                );
            }),
          'text',
        ),
      );
  }

  return options;
}
function addTools(s: Session, top: HTMLElement, k: string, followed: boolean, picks?: Set<string>) {
  const tools = actions();
  if (picks && !followed && s.canEdit) {
    const toggle = button(
      '',
      () => {
        if (picks.has(k)) picks.delete(k);
        else picks.add(k);
        update();
      },
      'primary',
    );
    const update = () => {
      toggle.textContent = picks.has(k) ? '✓ Selected' : 'Select';
      toggle.setAttribute('aria-pressed', String(picks.has(k)));
    };
    update();
    tools.append(toggle);
  } else if (s.canEdit && k !== s.me)
    tools.append(
      button(
        followed ? 'Unfollow' : 'Follow',
        () => s.review([k], followed),
        followed ? 'outline' : 'primary',
      ),
    );
  if (has('intent'))
    tools.append(
      button(
        'Full profile',
        async () => {
          const result = await intent.open('napplet:profile/open', { payload: { pubkey: k } });
          if (s.active && !result.ok) message('Profile not opened. You can stay here.');
        },
        'outline',
      ),
    );
  top.append(tools);
  if (s.me)
    top.append(
      actions(
        button('Groups', () => s.go('Groups', (w) => addToGroups(s, w, k)), 'outline'),
        button('Private details', () => s.go('Contact', (w) => editContact(s, w, k)), 'outline'),
      ),
    );
}
export async function person(s: Session, v: HTMLElement, k: string, picks?: Set<string>) {
  const preview = copyField('Public key', k);
  if (!s.api.people.has(k)) v.append(preview);
  await s.api.profiles([k]);
  if (!v.isConnected) return;
  preview.remove();
  const p = s.api.people.get(k),
    followed = s.followed.has(k);
  const top = box('intro'),
    aside = box('directory');
  v.append(box('columns', top, aside));
  if (p?.banner) top.append(s.media.picture(p.banner, '', 'banner'));
  top.append(s.portrait(k, 'portrait' + (p?.banner ? ' over' : '')), h(s.api.name(k)));
  if (p?.id) top.append(hint(p.id + ' · Unverified'));
  if (p?.about) top.append(el('p', 'copy', p.about));
  if (p?.site && /^https:\/\//i.test(p.site) && has('link'))
    top.append(
      button(
        p.site,
        async () => {
          if ((await link.open(p.site!)).status === 'denied' && s.active)
            message('Link not opened.');
        },
        'text',
      ),
    );
  addTools(s, top, k, followed, picks);
  const names = Object.values(s.data.groups)
    .filter((g) => g.keys.includes(k))
    .map((g) => g.name);
  if (names.length) top.append(hint('Only you · ' + names.join(', ')));
  top.append(
    actions(
      button('Following', () => connections(s, k, false), 'text'),
      button('Followers', () => connections(s, k, true), 'text'),
    ),
  );
  const options = publicActions(s, k);
  aside.append(options);
  aside.prepend(h('Recent posts'));
  const feed = box('');
  options.before(feed);
  await posts(s, feed, [k]);
  const list = winners((await s.api.query([{ kinds: [3], authors: [k], limit: 1 }], [k])).rows).get(
    k,
  );
  if (!v.isConnected) return;
  if (list) {
    const keys = members(list),
      shared = keys.filter((x) => s.followed.has(x));
    options.append(
      hint(keys.length + ' following observed' + (keys.includes(s.me) ? ' · Follows you' : '')),
    );
    if (shared.length)
      top.append(
        row('Shared follows · ' + shared.length, () => showKeys(s, 'Shared follows', shared)),
      );
  }
  const packs = await s.api.query([{ kinds: [30000, 39089], '#p': [k], limit: 12 }]);
  if (v.isConnected)
    for (const e of winners(packs.rows, address).values())
      options.append(
        row(
          title(e),
          () => s.go('Members', (w) => pack(s, w, e)),
          'Public list · Check latest membership',
        ),
      );
}
