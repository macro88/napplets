import type {
  Theme,
  NostrFilter,
  NostrEvent,
  EventTemplate,
} from "@napplet/sdk";
import { latest } from "./model.ts";

type Domains = Pick<
  typeof import("@napplet/sdk"),
  | "identity"
  | "outbox"
  | "shell"
  | "resource"
  | "upload"
  | "common"
  | "link"
  | "intent"
  | "inc"
>;
type Host = Partial<Domains> & {
  theme?: { get(): Promise<Theme>; onChanged(fn: (t: Theme) => void): unknown };
};
export const host = () => (window as Window & { napplet?: Host }).napplet;
export async function query(filter: NostrFilter) {
  const api = host()?.outbox;
  if (!api)
    throw Error("This shell could not provide access to public events.");
  const result = await api.query([filter]);
  if (result.error && !result.events?.length)
    throw Error(
      "Could not read from relays (" + result.error + "). Try again.",
    );
  const rows = result.events
    .map((r) => r.event)
    .filter(
      (e) =>
        (!filter.authors || filter.authors.includes(e.pubkey)) &&
        (!filter.kinds || filter.kinds.includes(e.kind)),
    );
  return { events: rows, partial: !!(result.incomplete || result.error) };
}
export async function record(author: string, kind: number) {
  const { events, partial } = await query({
    authors: [author],
    kinds: [kind],
    limit: 1,
  });
  if (partial)
    throw Error("Relay results are incomplete. Try again before editing.");
  const found = latest(events);
  return found
    ? { ...found, tags: found.tags.map((tag) => [...tag]) }
    : undefined;
}
export async function saveRecord(
  author: string,
  before: NostrEvent | undefined,
  event: EventTemplate,
  current: () => boolean,
) {
  const fresh = await record(author, event.kind);
  if (fresh?.id !== before?.id)
    throw Error(
      "Another update arrived. Copy your edits and reopen this editor to review the latest version.",
    );
  const api = host();
  if (
    !api?.outbox ||
    (await api.identity?.getPublicKey()) !== author ||
    !current()
  )
    throw Error("The active profile changed.");
  event.created_at = Math.max(
    Math.floor(Date.now() / 1000),
    (fresh?.created_at ?? 0) + 1,
  );
  const result = await api.outbox.publish(event);
  if (!result.ok)
    throw Error(result.error || "The shell declined publication.");
  if (result.event && result.event.pubkey !== author)
    throw Error("The shell returned a different author.");
  return result;
}
