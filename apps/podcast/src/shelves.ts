import { outbox, type NostrEvent, type NostrFilter, type RelayEventResult } from "@napplet/sdk";
import { https, nostrEpisodes, parseFeed, publicFeedUrl, type Episode, type Feed } from "./catalog.ts";
import { preview } from "./listening.ts";
import { readText } from "./material.ts";
import { sharedEpisodeRef, toSharedPost, type SharedPost } from "./shared.ts";

type Profile = { name: string; picture?: string };
const key = /^[a-f0-9]{64}$/;

function* batches(values: string[], size: number) {
  const keys = [...new Set(values.filter(value => key.test(value)))];
  for (let i = 0; i < keys.length; i += size) yield keys.slice(i, i + size);
}

async function read(filter: NostrFilter): Promise<RelayEventResult[]> {
  const {events, error} = await outbox.query(
    [filter], { timeoutMs: 9000, ...(filter.authors && { authors: filter.authors }) },
  );
  if (error) throw Error("Could not read Podcast updates.");
  // Outbox handles signature verification. Only take the requested scope.
  return events.filter(({event}) =>
    filter.kinds?.includes(event.kind) &&
    (!filter.authors || filter.authors.includes(event.pubkey)) &&
    (!filter.ids || filter.ids.includes(event.id)) &&
    (filter.since === undefined || event.created_at >= filter.since),
  ).slice(0, filter.limit);
}

function newest(a: NostrEvent, b: NostrEvent) {
  return b.created_at - a.created_at || a.id.localeCompare(b.id);
}

export async function loadProfiles(pubkeys: string[]): Promise<Map<string, Profile>> {
  const profiles = new Map<string, Profile>();
  for (const authors of batches(pubkeys, 48)) {
    const rows = await read({kinds:[0], authors, limit: authors.length});
    const seen = new Set<string>();
    for (const event of rows.map(row => row.event).sort(newest)) {
      if (seen.has(event.pubkey)) continue;
      seen.add(event.pubkey);
      try {
        const info = JSON.parse(event.content);
        const name = [info?.display_name, info?.name].find(
          value => typeof value === "string" && value.trim(),
        );
        if (name) profiles.set(event.pubkey, {
          name: name.trim().slice(0, 240),
          picture: typeof info.picture === "string" ? https(info.picture) : undefined,
        });
      } catch {
        // An unreadable name leaves the post identified by public key.
      }
    }
  }
  return profiles;
}

async function withShows(rows: RelayEventResult[]): Promise<Episode[]> {
  const shows: NostrEvent[] = [];
  for (const authors of batches(rows.map(row => row.event.pubkey), 32)) {
    const found = await read({kinds:[10154], authors, limit:authors.length});
    shows.push(...found.map(row => row.event));
  }
  return nostrEpisodes(rows, shows);
}

export async function loadShared(follows: string[], known: Episode[]) {
  const since = Math.floor(Date.now() / 1000) - 14 * 86400;
  const candidates = new Map<string, NostrEvent>();
  const quoted = new Set<string>();
  for (const authors of batches(follows, 32)) {
    const rows = await read({kinds:[1], authors, since, limit:80});
    for (const {event} of rows) {
      const ref = sharedEpisodeRef(event);
      if (!ref) continue;
      candidates.set(event.id, event);
      if ("eventId" in ref) quoted.add(ref.eventId);
    }
  }
  // Only public event IDs leave the napplet. RSS references stay local.
  const rows: RelayEventResult[] = [];
  for (const ids of batches([...quoted], 50)) {
    rows.push(...await read({ids, kinds:[54]}));
  }
  const episodes = await withShows(rows);
  const byEvent = new Map(episodes.map(ep => [ep.id, ep]));
  const byGuid = new Map(known.filter(ep => ep.itemGuid && !ep.showId.startsWith("import:private:"))
    .map(ep => [ep.itemGuid, ep]));
  const posts: SharedPost[] = [];
  for (const event of [...candidates.values()].sort(newest)) {
    const post = toSharedPost(event, ref =>
      "eventId" in ref ? byEvent.get("nostr:" + ref.eventId) : byGuid.get(ref.guid));
    if (post) posts.push(post);
    if (posts.length === 40) break;
  }
  const profiles = await loadProfiles(posts.map(post => post.author));
  const visible = new Set(posts.map(post => post.episodeId));
  return {posts, episodes: episodes.filter(ep => visible.has(ep.id)), profiles};
}

export async function fetchFeed(input: string): Promise<Feed> {
  const url = publicFeedUrl(input);
  if (!url) throw Error("Use a public HTTPS feed address.");
  const xml = await readText(url);
  const directory = await preview()?.feedBase?.(url).catch(() => null);
  return parseFeed(xml, url, false, directory);
}

export async function loadFollowedNew(
  following: string[], known: Episode[], isStarted: (id: string) => boolean = () => false,
): Promise<Episode[]> {
  const subscriptions = new Set(following);
  const episodes = new Map(known.filter(ep => subscriptions.has(ep.showId)).map(ep => [ep.id, ep]));
  const authors = following.filter(id => id.startsWith("nostr:")).map(id => id.slice(6));
  for (const group of batches(authors, 32)) {
    try {
      const rows = await read({kinds:[54], authors:group, limit:80});
      for (const ep of await withShows(rows)) episodes.set(ep.id, ep);
    } catch {
      // Keep cached episodes from this batch when a relay is unavailable.
    }
  }
  const feeds = [...subscriptions].filter(id => id.startsWith("rss:")).slice(0, 10);
  for (const id of feeds) {
    try {
      const feed = await fetchFeed(id.slice(4));
      for (const ep of feed.episodes) episodes.set(ep.id, ep);
    } catch {
      // An unavailable feed should not hide episodes from other subscriptions.
    }
  }
  return [...episodes.values()].filter(ep => !isStarted(ep.id))
    .sort((a, b) => b.published - a.published || a.id.localeCompare(b.id)).slice(0, 50);
}
