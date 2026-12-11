import type { NostrEvent } from '@napplet/sdk';
import type { Sources } from './gateway.js';
import { btn, el } from './view.js';

export function threadParent(
  source: Sources,
  parentId: string,
  rootId: string | undefined,
  active: () => boolean,
  open: (id: string) => void,
) {
  const context = el('div');
  if (rootId && rootId !== parentId)
    context.append(btn('View thread root', () => open(rootId)));

  const status = el('span', 'muted', 'Loading earlier note…');
  let parent: NostrEvent | undefined;
  let loading = false;
  const action = btn('Load earlier note', () => {
    if (parent) open(parentId);
    else void load();
  });
  action.hidden = true;
  context.append(status, action);

  function describe(note: NostrEvent) {
    const label = 'Replying to ' + source.name(note.pubkey) + ' · ' + note.content.slice(0, 100);
    if (action.textContent !== label) action.textContent = label;
  }
  async function load() {
    if (loading || !active()) return;
    loading = true;
    status.textContent = 'Loading earlier note…';
    action.setAttribute('aria-disabled', 'true');
    const event = await source.get(parentId).catch(() => undefined);
    if (!active()) return;
    loading = false;
    action.removeAttribute('aria-disabled');
    action.hidden = false;
    if (event?.kind !== 1) {
      status.textContent = 'Earlier note unavailable';
      return;
    }
    parent = event;
    status.hidden = true;
    describe(event);
    await source.profiles([event.pubkey]);
    if (active()) describe(event);
  }
  void load();
  return context;
}
