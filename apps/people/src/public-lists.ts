import { lists, type ListMutationResult, type NostrEvent } from '@napplet/sdk';
import { address, members, tag, title, winners } from './model.js';
import type { Session } from './session.js';
import { button, copyField, h, hint, message, problem, row } from './ui.js';

const supported = [10000, 30000, 39089];
export const listAccess =
  'Public list edits need Lists and Relay access, a signed-in account and a compatible signer. Review access in your shell.';

export async function submitPublicChange(
  s: Session,
  kind: number,
  submit: () => Promise<ListMutationResult>,
  recheck: () => void,
) {
  const unavailable = 'This public list is unavailable. ' + listAccess;
  if (!(await s.api.listKinds()).includes(kind)) throw problem(unavailable);
  await s.api.guard();
  let result: ListMutationResult | undefined;
  try {
    result = await submit();
  } catch {
    // The host may have sent the change before the call failed.
    result = undefined;
  }
  s.api.check();
  if (result?.ok === true) return;
  switch (result?.error) {
    case 'user-denied':
      throw problem('Request cancelled. Your choices are still here.');
    case 'unsupported':
    case 'unsupported-list':
    case 'not-signed-in':
      throw problem(unavailable);
    case 'list-conflict':
    case 'list-not-found':
      recheck();
      throw problem('The list changed. Review its members again.');
    default:
      recheck();
      throw problem('Public change unconfirmed. Check the list before trying again.');
  }
}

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
        const current = mute ? await muteList(s) : await s.api.current(kind, s.me, ref.identifier!);
        if (current?.id !== basis?.id) throw problem('The list changed. Review its members again.');
        const items = [{ itemType: 'pubkey', value: person, visibility: 'public' }] as const;
        await submitPublicChange(
          s,
          kind,
          () => remove ? lists.remove(ref, [...items]) : lists.add(ref, [...items], { create: !basis }),
          () => s.back(),
        );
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
