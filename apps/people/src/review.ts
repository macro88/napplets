import { identity } from '@napplet/sdk';
import { chunks, difference, members, winners, type Snapshot } from './model.js';
import type { Session } from './session.js';
import { actions, box, button, h, hint, message, row } from './ui.js';
const stamp = (entry: Snapshot) => new Date(entry.time).toLocaleString();
function compare(s: Session, entry: Snapshot) {
  const picks = new Set<string>();
  s.go('Compare', async (v) => {
    const missing = difference(entry.keys, s.all),
      added = difference(s.all, entry.keys);
    const old = box(
      'intro',
      h('Missing · ' + missing.length),
      hint('Compared with ' + stamp(entry) + '. Choose only the people you want back.'),
    );
    const extra = box(
      'directory',
      h('Added · ' + added.length),
      hint('These people will stay on your list.'),
    );
    v.append(box('columns', old, extra));
    await s.api.profiles([...missing.slice(0, 32), ...added.slice(0, 32)]);
    if (!v.isConnected) return;
    if (missing.length) old.append(s.select(missing, false, undefined, 'restore', picks));
    extra.append(s.list(added));
  });
}
function history(s: Session) {
  s.go('History', (v) => {
    v.append(
      h('Following history'),
      hint(
        'On this device only. Keep every change for 30 days, one copy per month for 12 months and pinned copies until unpinned.',
      ),
    );
    for (const entry of s.book.history) {
      const b = row(
        stamp(entry),
        () => compare(s, entry),
        entry.keys.length + ' follows' + (entry.pin ? ' · Pinned' : ''),
      );
      v.append(
        box(
          'item',
          b,
          button(
            entry.pin ? 'Unpin' : 'Pin',
            () =>
              s.lock(async () => {
                await s.book.save(
                  s.book.history.map((e) => (e === entry ? { ...e, pin: !e.pin } : e)),
                );
                s.repaint();
              }),
            'text',
          ),
        ),
      );
    }
    if (!s.book.history.length) v.append(hint('No snapshots saved yet.'));
    v.append(
      h('Private backups'),
      hint(
        'Encrypted transfer is unavailable here. Your contacts, groups, favourites, preferences, subscriptions and history stay on this device.',
      ),
    );
  });
}
type Category =
  | 'Missing profiles'
  | 'Similar names'
  | 'Possible moves'
  | 'No follow back seen'
  | 'Muted follows'
  | number;
async function checkProfiles(
  s: Session,
  authors: string[],
  keys: Set<string>,
  names: Map<string, string>,
  category: Category,
) {
  let unknown = 0;
  const partial = await s.api.profiles(authors);
  for (const k of authors) {
    const p = s.api.people.get(k);
    if (!p) {
      if (category === 'Missing profiles' && !partial) keys.add(k);
      else unknown++;
    } else if (category === 'Similar names') {
      const name = p.name
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[\s._-]/g, '');
      const first = names.get(name);
      if (name && first) {
        keys.add(first);
        keys.add(k);
      }
      names.set(name, k);
    } else if (
      category === 'Possible moves' &&
      /\b(moved to|new account|migrated to)\b/i.test(p.about)
    )
      keys.add(k);
  }
  return unknown;
}
async function checkEvents(
  s: Session,
  authors: string[],
  keys: Set<string>,
  period: boolean,
  since: Date,
) {
  let unknown = 0;
  const page = await s.api.query(
    authors.map((k) => ({ authors: [k], kinds: period ? [1] : [3], limit: 1 })),
    authors,
  );
  const rows = winners(page.rows);
  for (const k of authors) {
    const event = rows.get(k);
    if (page.partial || !event) {
      unknown++;
      continue;
    }
    if (period ? event.created_at < since.getTime() / 1000 : !members(event).includes(s.me))
      keys.add(k);
  }

  return unknown;
}
function inspect(s: Session, category: Category) {
  const period = typeof category === 'number';
  const title = period ? 'No posts seen · ' + category + ' months' : category;
  const picks = new Set<string>();
  s.go('Review', async (v) => {
    v.append(
      h(title),
      hint(
        'Limited to the relays and account data available here. Check each profile before removing anyone.',
      ),
    );
    const status = hint('Checking…');
    v.append(status);
    const keys = new Set<string>(),
      names = new Map<string, string>();
    let unknown = 0,
      count = 0;
    if (category === 'Muted follows') {
      const muted = await identity.getMutes();
      for (const k of muted) if (s.followed.has(k)) keys.add(k);
      count = s.all.length;
    } else {
      const since = new Date();
      if (period) since.setUTCMonth(since.getUTCMonth() - category);
      for (const authors of chunks(s.all, 16)) {
        if (!v.isConnected) return;
        if (category === 'No follow back seen' || period) {
          unknown += await checkEvents(s, authors, keys, period, since);
        } else {
          unknown += await checkProfiles(s, authors, keys, names, category);
        }
        count += authors.length;
        status.textContent = 'Checked ' + count + ' of ' + s.followed.size;
      }
    }
    if (!v.isConnected) return;
    if (category === 'Possible moves')
      v.append(hint('Based on words in public bios. Verify the new key independently.'));
    if (category === 'Similar names')
      v.append(hint('Similar spelling alone cannot establish impersonation.'));
    if (period)
      v.append(
        hint(
          'Latest observed short post older than ' +
            category +
            ' months. People with no known posts are excluded.',
        ),
      );
    status.textContent =
      keys.size + ' possible matches among ' + count + ' checked · ' + unknown + ' unknown';
    if (unknown) v.append(button('Retry', () => s.paint(), 'text'));
    if (keys.size) {
      await s.api.profiles([...keys].slice(0, 32));
      if (v.isConnected) v.append(s.select([...keys], true, undefined, 'unfollow', picks));
    }
  });
}
export function review(s: Session, v: HTMLElement) {
  const left = box('intro', h('Following review'));
  const right = box('directory');
  v.append(box('columns', left, right));
  const prior = s.book.history.find((e) => e.id !== s.basis?.id);
  if (prior && s.ready) {
    const minus = difference(prior.keys, s.all).length,
      plus = difference(s.all, prior.keys).length;
    if (minus || plus)
      left.append(
        row('Your list changed', () => compare(s, prior), minus + ' missing · ' + plus + ' added'),
      );
  }
  left.append(
    row('Following history', () => history(s), 'Compare and restore · On this device only'),
    button(
      'Check for changes',
      () =>
        s.lock(async () => {
          await s.refresh();
          s.repaint();
          if (s.ready) message('Checked Following.');
        }),
      'text',
    ),
  );
  if (!s.ready || !s.followed.size) return;
  right.append(
    h('No recent posts seen'),
    actions(...[3, 6, 12].map((n) => button(n + ' months', () => inspect(s, n), 'outline'))),
  );
  for (const name of [
    'Missing profiles',
    'Similar names',
    'Possible moves',
    'No follow back seen',
    'Muted follows',
  ] as const)
    right.append(row(name, () => inspect(s, name)));
  right.append(hint('These are clues. Nothing changes unless you approve it.'));
}
