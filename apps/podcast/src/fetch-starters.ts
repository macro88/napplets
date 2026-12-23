import { outbox, type NostrEvent, type NostrFilter } from "@napplet/sdk";
import { runtimeHasDomain } from "./domain-availability.ts";
import {
  signedStarterEvent, starterQuery, verifiedStarterIds, verifyStarters, type Starters,
} from "./starters.ts";

async function query(filters: NostrFilter[]): Promise<NostrEvent[]> {
  const response = await outbox.query(filters, { timeoutMs: 4500 });
  if (response.error) throw Error("Starter lookup unavailable");
  return response.events.map(row => row.event);
}

async function resolve(set: NostrEvent, publisher: string, ids: string[]) {
  const episodes: NostrEvent[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const rows = await query([{ kinds: [54], ids: batch, limit: batch.length }]);
    episodes.push(...rows.filter(e => e && batch.includes(e.id) && signedStarterEvent(e, 54)));
  }
  const authors = [...new Set(episodes.map(e => e.pubkey))];
  const shows: NostrEvent[] = [];
  for (let i = 0; i < authors.length; i += 32) {
    const batch = authors.slice(i, i + 32);
    shows.push(...await query([{ kinds: [10154], authors: batch, limit: batch.length }]));
  }
  return verifyStarters({ set, episodes, shows }, publisher);
}

export async function fetchStarters(publisher: string, since: number): Promise<Starters | null> {
  if (!runtimeHasDomain("outbox")) return null;
  try {
    const sets = await query(starterQuery(publisher));
    const candidates = sets.slice(0, 5).filter(set => set?.created_at > since)
      .map(set => ({ set, ids: verifiedStarterIds(set, publisher) }))
      .filter(candidate => candidate.ids.length)
      .sort((a, b) => b.set.created_at - a.set.created_at || a.set.id.localeCompare(b.set.id));
    // Only verified publisher references can trigger episode and show lookups.
    for (const { set, ids } of candidates) {
      const resolved = await resolve(set, publisher, ids);
      if (resolved) return resolved;
    }
  } catch {
    // Optional reads must leave the bundled or cached starters in place.
  }
  return null;
}
