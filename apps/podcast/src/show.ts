import type { NostrEvent } from "@napplet/sdk";
import { https, publicUrl, type ShowInfo } from "./catalog.ts";
export { showInfo, type ShowInfo } from "./catalog.ts";

// NIP-F4 requires a reciprocal claim from the author before showing a host
// byline. A newer authored-podcasts list can withdraw the original claim.
export function confirmedHosts(show: ShowInfo, claims: NostrEvent[]): string[] {
  const newest = new Map<string, NostrEvent>();
  for (const event of claims) {
    if (event.kind !== 10164) continue;
    const previous = newest.get(event.pubkey);
    if (!previous || event.created_at > previous.created_at ||
        (event.created_at === previous.created_at && event.id < previous.id)) {
      newest.set(event.pubkey, event);
    }
  }
  return show.hosts.filter(host => newest.get(host)?.tags.some(
    ([tag, author]) => tag === "p" && author && "nostr:" + author === show.id,
  ));
}

export function byline(names: string[], feedUrl?: string): string | null {
  const hosts = names.map(name => name.trim()).filter(Boolean);
  if (hosts.length === 1) return "Hosted by " + hosts[0];
  if (hosts.length > 1) return "Hosted by " + hosts.slice(0, -1).join(", ") + " and " + hosts.at(-1);
  const url = https(feedUrl);
  return url ? "From " + new URL(url).hostname : null;
}

export function showActions(started: boolean, following: boolean): {
  primary: "play-newest" | "follow";
  secondary: "follow" | "play-newest" | "following";
} {
  if (following) return { primary: "play-newest", secondary: "following" };
  return started
    ? { primary: "follow", secondary: "play-newest" }
    : { primary: "play-newest", secondary: "follow" };
}

export function showShareText(show: ShowInfo, npub?: string): string | null {
  if (show.id.startsWith("nostr:")) return npub ? show.title + "\n\nnostr:" + npub : null;
  if (!show.id.startsWith("rss:") || !show.website) return null;
  const website = publicUrl(show.website);
  return website && website !== https(show.id.slice(4)) ? show.title + "\n\n" + website : null;
}
