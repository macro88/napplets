import { intent } from '@napplet/sdk';
import { runtimeHasDomain } from './domain-availability.js';
import { icon, select, button } from './view.js';
import type { Data } from './data.js';
import type { Row } from './model.js';
export function reader(
  row: Row,
  data: Data,
  anchor: () => void,
  selected: () => string | undefined,
  open: (r: Row) => Promise<void>,
) {
  const action = button('Open thread', async () => {
    const initial = selected();
    anchor();
    let response;
    // The note role has no event-kind negotiation. Keep NIP-22 comments inline.
    if (row.event?.kind === 1 && runtimeHasDomain('intent'))
      try {
        const readers = await intent.available('note');
        const supportsTarget =
          readers.available &&
          readers.archetype === 'note' &&
          readers.candidates.some((c) =>
            c.contracts?.some(
              (t) =>
                t.convention === 'napplet:note/open' &&
                t.params.length === 1 &&
                t.params[0] === 'target',
            ),
          );
        if (supportsTarget && !data.closed && action.isConnected && selected() === initial)
          response = await intent.open('napplet:note/open', {
            payload: { target: { type: 'event', id: row.id } },
          });
      } catch {
        /* The inline exchange remains usable. */
      }
    if (data.closed || response?.ok || !action.isConnected || selected() !== initial) return;
    if (selected() !== row.id) await open(row);
    if (selected() === row.id && !data.closed) {
      const info = document.querySelector<HTMLElement>('#reader')!;
      info.className = 'message';
      info.replaceChildren(
        'No compatible reader opened. You can reply here.',
        select(row.id, 'meta'),
      );
      if (initial === row.id) document.querySelector<HTMLTextAreaElement>('#editor textarea')?.focus({ preventScroll: true });
    }
  });
  action.append(icon('open'));
  return action;
}
