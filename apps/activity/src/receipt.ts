import type { identity, NostrEvent as Event } from '@napplet/sdk';
import { tag, hex, address, type Row } from './model.js';
export type Zap = Awaited<ReturnType<typeof identity.getZaps>>[number];

// The shell must validate the signature, provider and invoice. Verify the
// projection against the same receipt before associating a public target.
export function projectReceipt(
  z: Zap,
  me: string,
  get: (id?: string) => Event | undefined,
  muted: Set<string>,
): Row | undefined {
  const receipt = get(z.eventId);
  if (
    !receipt ||
    receipt.content !== '' ||
    ['p', 'P', 'a', 'e', 'description', 'bolt11'].some(
      (t) => receipt.tags.filter((x) => x[0] === t).length > 1,
    ) ||
    (tag(receipt, 'P') && tag(receipt, 'P') !== z.sender) ||
    receipt.kind !== 9735 ||
    !hex(z.sender) ||
    muted.has(z.sender) ||
    !Number.isSafeInteger(z.amount) ||
    z.amount <= 0 ||
    tag(receipt, 'p') !== me
  )
    return;
  try {
    const req = JSON.parse(tag(receipt, 'description')!) as Event;
    if (
      ['p', 'amount', 'e', 'a'].some(
        (t) => req.tags.filter((x) => x[0] === t).length > 1,
      ) ||
      req.kind !== 9734 ||
      req.pubkey !== z.sender ||
      req.tags.some((t) => t[0] === 'anon') ||
      tag(req, 'p') !== me ||
      req.content !== (z.content ?? '') ||
      !tag(receipt, 'bolt11')
    )
      return;
    if (
      tag(req, 'amount') !== undefined &&
      Number(tag(req, 'amount')) !== z.amount
    )
      return;
    for (const k of ['e', 'a']) if (tag(receipt, k) !== tag(req, k)) return;
    const ref = tag(req, 'e') || tag(req, 'a'),
      target = get(ref);
    if (ref && target?.pubkey !== me) return;
    if (target && tag(req, 'a') && address(target) !== tag(req, 'a')) return;
    return {
      id: z.eventId,
      actor: z.sender,
      time: receipt.created_at,
      reason: 'Zapped ' + (z.amount / 1000).toLocaleString() + ' sats',
      text: req.content,
      target,
      conversation: !!req.content.trim(),
    };
  } catch {
    return;
  }
}
