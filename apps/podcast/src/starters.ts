import type { NostrEvent, NostrFilter } from "@napplet/sdk";
import { verifyEvent } from "nostr-tools/pure";
import { type Episode, nostrEpisodes } from "./catalog.ts";

export const STARTER_SET_KIND = 30004;
export const STARTER_SET_D = "podcast-starters";
export type StarterBundle = {
  set: NostrEvent | null;
  episodes: NostrEvent[];
  shows: NostrEvent[];
};
export type Starters = { createdAt: number; episodes: Episode[] };
const hex = /^[a-f0-9]{64}$/;

// Verify fresh field copies. nostr-tools caches the result on the supplied
// object, but callers may reuse or mutate those objects across refreshes.
export function signedStarterEvent(event: NostrEvent, expectedKind: number): boolean {
  if (!event || event.kind !== expectedKind) return false;
  const { kind, id, pubkey, sig, tags, content, created_at } = event;
  return Number.isSafeInteger(created_at) && created_at >= 0 &&
    hex.test(pubkey) && hex.test(id) && /^[a-f0-9]{128}$/.test(sig) &&
    verifyEvent({ kind, id, pubkey, sig, tags, content, created_at });
}

export function verifiedStarterIds(set: NostrEvent | null, publisher: string): string[] {
  if (!set || set.pubkey !== publisher || !signedStarterEvent(set, STARTER_SET_KIND)) return [];
  const addresses = set.tags.filter(tag => tag[0] === "d");
  if (addresses.length !== 1 || addresses[0]?.[1] !== STARTER_SET_D) return [];
  const ids = new Set<string>();
  for (const [name, id] of set.tags) {
    if (name !== "e") continue;
    if (!id || !hex.test(id)) return [];
    ids.add(id);
  }
  return [...ids];
}

export function verifyStarters(bundle: StarterBundle, publisher: string): Starters | null {
  if (!bundle?.set || !Array.isArray(bundle.episodes) || !Array.isArray(bundle.shows)) return null;
  const ids = verifiedStarterIds(bundle.set, publisher);
  if (!ids.length) return null;
  const hints = new Map(bundle.set.tags.filter(t => t[0] === "e").map(t => [t[1], t[2]]));
  const events = bundle.episodes
    .filter(e => e && hints.has(e.id) && signedStarterEvent(e, 54))
    .map(event => {
      const hint = hints.get(event.id);
      return { event, sidecar: { relayHints: hint ? [hint] : [] } };
    });
  const authors = new Set(events.map(row => row.event.pubkey));
  const shows = bundle.shows.filter(s => s && authors.has(s.pubkey) && signedStarterEvent(s, 10154));
  const byId = new Map(nostrEpisodes(events, shows).map(ep => [ep.id, ep]));
  const episodes = ids.flatMap(id => byId.get("nostr:" + id) ?? []);
  return episodes.length ? { createdAt: bundle.set.created_at, episodes } : null;
}

export function newestStarters(candidates: (Starters | null)[]): Starters | null {
  let newest: Starters | null = null;
  for (const candidate of candidates) {
    if (candidate && (!newest || candidate.createdAt > newest.createdAt)) newest = candidate;
  }
  return newest;
}

export function starterQuery(publisher: string): NostrFilter[] {
  return [{ kinds: [STARTER_SET_KIND], authors: [publisher], "#d": [STARTER_SET_D], limit: 5 }];
}
