import type { NostrEvent } from "@napplet/sdk";
import type { Episode } from "./catalog.ts";

export type SharedPost = {
  id: string;
  author: string;
  createdAt: number;
  text: string;
  episodeId: string;
  startAt: number | null;
};
type Reference = { eventId: string } | { guid: string };

export function parseStartAt(text: string): number | null {
  const match = /\bStart at (?:(\d{1,6}):)?([0-5]?\d):([0-5]\d)(?![:\w])/.exec(text);
  if (!match || (match[1] && match[2]!.length !== 2)) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

export function sharedEpisodeRef(ev: NostrEvent): Reference | null {
  const prefix = "podcast:item:guid:";
  let guid: string | undefined;
  for (const [tag, value] of ev.tags) {
    if (!value) continue;
    if (tag === "q" && /^[a-f0-9]{64}$/.test(value)) return {eventId: value};
    if (tag === "i" && value.startsWith(prefix) && value.length > prefix.length) {
      guid ??= value.slice(prefix.length);
    }
  }
  return guid ? {guid} : null;
}

export function toSharedPost(
  ev: NostrEvent, resolve: (ref: Reference) => Episode | undefined,
): SharedPost | null {
  if (ev.kind !== 1) return null;
  const ref = sharedEpisodeRef(ev);
  if (!ref) return null;
  const episode = resolve(ref);
  if (!episode) return null;
  const start = parseStartAt(ev.content);
  return {
    id: ev.id,
    author: ev.pubkey,
    createdAt: ev.created_at,
    text: ev.content,
    episodeId: episode.id,
    startAt: start !== null && episode.duration !== undefined && start >= episode.duration ? null : start,
  };
}
