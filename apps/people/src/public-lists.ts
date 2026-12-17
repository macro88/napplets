import { lists, type NostrEvent } from '@napplet/sdk';
import { address, members, tag, title, winners } from './model.js';
import type { Session } from './session.js';
import { button, copyField, h, hint, message, problem, row } from './ui.js';

const supported = [10000, 30000, 39089];

async function muteList(s: Session) {
  const rows = await s.api.read([{ kinds: [10000], authors: [s.me], limit: 1 }], [s.me]);
  return winners(rows.filter(e => e.kind === 10000)).get(s.me);
}

function review(s: Session, person: string, basis?: NostrEvent) {
  const kind = basis?.kind ?? 10000;
  const mute = kind === 10000;
  const ref = mute ? { kind } : { kind, identifier: tag(basis!, 'd') };
  const remove = !!basis && members(basis).includes(person);
  const name = mute ? 'your public mute list' : title(basis!);
  const action = remove ? 'Remove from ' : 'Add to ';
  const label = mute ? (remove ? 'Remove public mute' : 'Mute publicly') : action + name;

  return row(label, () => s.go('Review', v => {
    v.append(
      h(label),
      hint(s.api.name(person) + ' · This changes public membership. Private entries stay unchanged.'),
      copyField('Public key', person),
      button('Continue to approval', () => s.lock(async () => {
        await s.api.guard();
        if (!(await s.api.listKinds()).includes(kind)) throw problem('This public list is unavailable.');
        s.api.check();
        const current = mute ? await muteList(s) : await s.api.current(kind, s.me, ref.identifier!);
        if (current?.id !== basis?.id) throw problem('The list changed. Review its members again.');
        await s.api.guard();
        const items = [{ itemType: 'pubkey', value: person, visibility: 'public' }] as const;
        const result = remove
          ? await lists.remove(ref, [...items])
          : await lists.add(ref, [...items], { create: !basis });
        s.api.check();
        if (!result.ok) throw problem('Public change not confirmed. Check the list before retrying.');
        s.back();
        message('Public change approved.');
      }), 'primary'),
    );
    if (!mute) v.prepend(hint((kind === 30000 ? 'Follow set' : 'Starter pack') + ' · ' + ref.identifier));
  }), mute ? 'Public key only' : (kind === 30000 ? 'Follow set' : 'Starter pack') + ' · ' + ref.identifier);
}

export function publicLists(s: Session, person: string) {
  if (!s.kinds.some(kind => supported.includes(kind))) return;
  return button('Public lists and mutes', () => s.go('Public lists', async v => {
    v.append(h('Public lists and mutes'), hint('Choose a public change for ' + s.api.name(person) + '.'));
    const kinds = s.kinds.filter(kind => supported.includes(kind) && kind !== 10000);
    if (s.kinds.includes(10000)) {
      try {
        const mute = await muteList(s);
        if (!v.isConnected) return;
        v.append(review(s, person, mute));
      } catch {
        s.api.check();
        if (!v.isConnected) return;
        v.append(hint('Could not check public mutes.'));
      }
    }
    if (!kinds.length) return;
    const rows = await s.api.read([{ kinds, authors: [s.me], limit: 64 }], [s.me]);
    if (!v.isConnected) return;
    for (const event of winners(rows, address).values()) {
      if (event.pubkey !== s.me || !kinds.includes(event.kind) || !tag(event, 'd') ||
          event.tags.filter(t => t[0] === 'd').length !== 1) continue;
      v.append(review(s, person, event));
    }
    if (rows.length === 64) v.append(hint('Showing the latest public lists.'));
    if (!rows.length) v.append(hint('No public lists found. Create one from Groups.'));
  }), 'text');
}
