import { lists } from '@napplet/sdk';
import { pack, tabs } from './pack.js';
import type { Session } from './session.js';
import {
  address,
  difference,
  fields,
  members,
  short,
  tag,
  title,
  unique,
  winners,
  type Contact,
  type Group,
} from './model.js';
import { bar, box, button, el, h, hint, input, label, message, problem, row } from './ui.js';

const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('');
const local = 'On this device only';
export function editContact(s: Session, v: HTMLElement, k: string) {
  const contact = s.data.contacts[k] || {};
  const favourite = input('Favourite', '', 'checkbox');
  favourite.checked = !!contact.favourite;
  v.append(h(s.api.name(k)), hint('Private details · ' + local), label('Favourite', favourite));
  const entries = Object.entries(fields).map(([field, name]) => {
    const key = field as keyof typeof fields;
    const control =
      key === 'notes' ? el('textarea') : input(name, '', key === 'met' ? 'date' : 'text');
    control.maxLength = key === 'notes' ? 4096 : 240;
    control.value = contact[key] || '';
    v.append(label(name, control));
    return { key, control };
  });
  v.append(
    button(
      'Save contact',
      () =>
        s.lock(async () => {
          const next: Contact = { favourite: favourite.checked };
          for (const { key, control } of entries) next[key] = control.value.trim();
          await s.book.edit((data) => {
            data.contacts[k] = next;
          });
          s.back();
          message('Contact saved on this device.');
        }),
      'primary',
    ),
  );
  if (s.data.contacts[k])
    v.append(
      button(
        'Remove private details',
        () =>
          s.go('Remove', (w) => {
            w.append(
              h('Remove these private details?'),
              hint('This leaves your follows and groups unchanged.'),
              button(
                'Remove',
                () =>
                  s.lock(async () => {
                    await s.book.edit((data) => {
                      delete data.contacts[k];
                    });
                    s.open('Following');
                  }),
                'outline',
              ),
            );
          }),
        'wide',
      ),
    );
}
function create(s: Session, k?: string) {
  s.go('New group', (v) => {
    const name = input('Group name');
    name.maxLength = 80;
    v.append(
      h('New group'),
      hint('Private · ' + local),
      label('Name', name),
      button(
        'Create group',
        () =>
          s.lock(async () => {
            if (!name.value.trim()) throw problem('Enter a group name.');
            const key = randomId();
            await s.book.edit((d) => {
              d.groups[key] = { name: name.value.trim(), keys: k ? [k] : [] };
            });
            if (k) s.back();
            else s.replace('Group', (w) => group(s, w, key));
          }),
        'primary',
      ),
    );
  });
}
export function addToGroups(s: Session, v: HTMLElement, k: string) {
  v.append(h('Groups for ' + s.api.name(k)), hint('Private · ' + local));
  for (const [id, g] of Object.entries(s.data.groups)) {
    const member = g.keys.includes(k);
    v.append(
      row(
        (member ? '✓ ' : '') + g.name,
        () =>
          s.lock(async () => {
            await s.book.edit((d) => {
              d.groups[id]!.keys = member ? g.keys.filter((x) => x !== k) : [...g.keys, k];
            });
            s.repaint();
          }),
        member ? 'Remove from group' : 'Add to group',
      ),
    );
  }
  v.append(button('New group', () => create(s, k), 'outline'));
}
export async function groups(s: Session, v: HTMLElement) {
  if (!s.me) return;
  const left = box(
    'intro',
    bar(
      h('My groups'),
      button('+', () => create(s), 'plus', 'New group'),
    ),
    hint('Private · ' + local),
  );
  const right = box('directory', h('Follow packs'));
  v.append(box('columns', left, right));
  const entries = Object.entries(s.data.groups);
  if (!entries.length)
    left.append(
      row('Create a group', () => create(s), 'Keep people together without following them.'),
    );
  for (const [id, g] of entries)
    left.append(
      row(
        g.name,
        () => s.go('Group', (w) => group(s, w, id)),
        'Private · ' + g.keys.length + ' people',
      ),
    );
  right.append(button('Find packs', () => s.open('Discover'), 'text'));
  for (const [id, sub] of Object.entries(s.data.packs)) {
    const b = row(
      sub.name,
      async () => {
        const current = await s.api.current(39089, sub.owner, sub.d);
        s.go('Members', (w) => pack(s, w, current));
      },
      'Checking for changes…',
    );
    right.append(b);
    const status = b.querySelector('small')!;
    void s.api
      .current(39089, sub.owner, sub.d)
      .then((e) => {
        const keys = members(e);
        status.textContent =
          e.id === sub.edition
            ? 'Up to date'
            : difference(keys, sub.keys).length +
              ' added · ' +
              difference(sub.keys, keys).length +
              ' removed';
      })
      .catch(() => {
        status.textContent = 'Could not check. Tap to retry.';
      });
    right.append(
      button(
        'Unsubscribe',
        () =>
          s.lock(async () => {
            await s.book.edit((d) => {
              delete d.packs[id];
            });
            s.repaint();
          }),
        'text',
      ),
    );
  }
  const own = await s.api.query([{ kinds: [30000, 39089], authors: [s.me], limit: 64 }], [s.me]);
  for (const e of winners(own.rows, address).values()) {
    if (!tag(e, 'd') || !members(e).length) continue;
    const b = row(
      title(e),
      () => s.go('Members', (w) => pack(s, w, e)),
      'Public · ' + members(e).length + ' people',
    );
    (e.kind === 39089 ? right : left).append(b);
  }
  if (own.partial) left.append(hint('Public lists may be incomplete.'));
}
function publish(s: Session, group: Group, kind: number) {
  s.go('Publish', (v) => {
    const name = input('Public title');
    const identifier = randomId();
    v.append(
      h(kind === 39089 ? 'Create a public follow pack' : 'Create a public list'),
      hint(
        'As ' +
          short(s.me) +
          ' · The new title and all ' +
          group.keys.length +
          ' public keys will be visible. Your private group stays separate.',
      ),
      label('Public title', name),
      s.list(group.keys),
      button(
        'Continue to approval',
        () =>
          s.lock(async () => {
            if (!name.value.trim()) throw problem('Enter a public title.');
            await s.api.guard();
            const r = await lists.add(
              { kind, identifier },
              group.keys.map((value) => ({ itemType: 'pubkey', value, visibility: 'public' })),
              { create: true, title: name.value.trim() },
            );
            s.api.check();
            if (!r.ok) throw problem('Publication not confirmed. Your private group is unchanged.');
            s.open('Groups');
            message('Public creation approved. Check the new list before sharing.');
          }),
        'primary',
      ),
    );
  });
}
function editMembers(s: Session, top: HTMLElement, g: Group, id: string) {
  top.append(
    button(
      'Edit members',
      () =>
        s.go('Edit group', async (w) => {
          const name = input('Group name', g.name);
          w.append(h('Edit group'), label('Group name', name));
          const keys = unique([...g.keys, ...s.all, ...Object.keys(s.data.contacts)]);
          const choice = new Set(g.keys);
          await s.api.profiles(keys.slice(0, 32));
          w.append(
            hint('Open any profile to add someone you don’t follow.'),
            s.list(keys, (k) => {
              const b = button(
                choice.has(k) ? '✓' : '',
                () => {
                  if (choice.has(k)) choice.delete(k);
                  else choice.add(k);
                  b.textContent = choice.has(k) ? '✓' : '';
                  b.setAttribute('aria-pressed', String(choice.has(k)));
                },
                'pick',
                'Include ' + s.api.name(k),
              );
              b.setAttribute('aria-pressed', String(choice.has(k)));
              return b;
            }),
            box(
              'sticky',
              button(
                'Save group',
                () =>
                  s.lock(async () => {
                    if (!name.value.trim()) throw problem('Enter a group name.');
                    await s.book.edit((d) => {
                      d.groups[id] = { keys: [...choice], name: name.value.trim() };
                    });
                    s.back();
                  }),
                'primary',
              ),
            ),
          );
        }),
      'outline',
    ),
  );
}
async function group(s: Session, v: HTMLElement, id: string) {
  const g = s.data.groups[id]!;
  const top = box('intro', h(g.name), hint('Private · ' + g.keys.length + ' people · ' + local));
  const body = box('directory');
  v.append(box('columns', top, body));
  editMembers(s, top, g, id);
  if (g.keys.length) {
    if (s.kinds.includes(30000))
      top.append(button('Create public list', () => publish(s, g, 30000), 'text'));
    if (s.kinds.includes(39089))
      top.append(button('Create follow pack', () => publish(s, g, 39089), 'text'));
  }
  top.append(
    button(
      'Delete group',
      () =>
        s.go('Delete', (w) => {
          w.append(
            h('Delete ' + g.name + '?'),
            hint('Your follows will stay.'),
            button(
              'Delete group',
              () =>
                s.lock(async () => {
                  await s.book.edit((d) => {
                    delete d.groups[id];
                  });
                  s.open('Groups');
                }),
              'outline',
            ),
          );
        }),
      'text',
    ),
  );
  await s.api.profiles(g.keys.slice(0, 32));
  if (!v.isConnected) return;
  if (g.keys.length) {
    body.append(
      hint(
        'Previewing posts may reveal interest in these keys to relays. Private feed handoff unavailable.',
      ),
    );
    tabs(s, body, g.keys, () => s.list(g.keys));
  } else body.append(hint('No members yet. Edit members or open a profile.'));
}
