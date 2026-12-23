import { bech32, hex } from "@scure/base";
import type { NostrEvent, RelayEventResult } from "@napplet/sdk";

export interface Episode {
  id: string;
  showId: string;
  relayHint?: string;
  show: string;
  title: string;
  description: string;
  audio: string;
  mime?: string;
  alternatives?: { url: string; mime?: string }[];
  image?: string;
  page?: string;
  feed?: string;
  itemGuid?: string;
  published: number;
  duration?: number;
  transcript?: string;
  chapters?: string;
  embeddedChapters?: Passage[];
}
export interface Passage {
  time?: number;
  text: string;
}
export interface Feed {
  id: string;
  title: string;
  episodes: Episode[];
  image?: string;
  description?: string;
  website?: string;
}
export const formatTime = (seconds: number) => {
  const value = Math.max(0, Math.floor(seconds || 0));
  const hours = Math.floor(value / 3600);
  return (
    (hours ? hours + ":" : "") +
    String(Math.floor(value / 60) % 60).padStart(hours ? 2 : 1, "0") +
    ":" +
    String(value % 60).padStart(2, "0")
  );
};
export const durationLabel = (seconds: number) =>
  seconds < 60 ? formatTime(seconds) : Math.ceil(seconds / 60) + " min";
export function parseTime(raw: string): number | undefined {
  if (!/^\d+(?::\d{1,2}){0,2}(?:[.,]\d+)?$/.test(raw.trim())) return;
  const seconds = raw
    .trim()
    .replace(",", ".")
    .split(":")
    .reduce((n, v) => n * 60 + Number(v), 0);
  return Number.isFinite(seconds) ? seconds : undefined;
}
export function https(raw?: string | null, base?: string): string | undefined {
  if (!raw?.trim() || raw.length > 4096) return;
  try {
    const u = new URL(raw.trim(), base);
    if (u.protocol === "https:" && !u.username && !u.password) return u.href;
  } catch {
    /* Missing or invalid publisher reference. */
  }
}
const clean = (s?: string | null, limit = 240) =>
  (s ?? "").trim().slice(0, limit);
const child = (el: Element, key: string) =>
  Array.from(el.children).find((c) => c.localName.toLowerCase() === key);
const simple = (el: Element, key: string) =>
  clean(child(el, key)?.textContent, 2048);
function xml(raw: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(raw))
    throw Error("This feed declares unsupported entities.");
  const doc = new DOMParser().parseFromString(raw, "application/xml");
  if (doc.getElementsByTagName("parsererror").length)
    throw Error("This feed contains unreadable XML.");
  return doc.documentElement;
}
export function publicUrl(candidate: string, localImport = false) {
  const safe = https(candidate);
  if (!safe) return;
  const link = new URL(safe);
  let path: string;
  try {
    path = decodeURIComponent(link.pathname);
  } catch {
    return;
  }
  if (
    link.search ||
    link.hash ||
    /(?:token|secret|private|member|patreon|premium|signed|auth|passkey|access.key)/i.test(
      link.hostname + path,
    ) ||
    /[a-f\d]{24,}/i.test(path) ||
    (!localImport && /[a-zA-Z\d_-]{35,}/.test(path))
  )
    return;
  return safe;
}
export function publicFeedUrl(input: string) {
  const url = publicUrl(input, true);
  if (!url) return;
  const parts = decodeURIComponent(new URL(url).pathname).split("/");
  for (const part of parts) {
    const stem = part.replace(/\.(rss|xml|atom)$/i, "");
    if (stem.length < 35) continue;
    // Keep readable public slugs and publisher names with decimal feed IDs.
    // These patterns cannot identify every access credential in a URL.
    const words = stem.split("-");
    const readable = words.length >= 3 && words.every(word => /^[a-z]{1,22}$|^\d{1,8}$/.test(word));
    const namedFeed = /^[a-z]{24,64}\d{6,14}$/.test(stem);
    if (!readable && !namedFeed) return;
  }
  return url;
}
function podloveChapters(item: Element): Passage[] | undefined {
  const chapters = Array.from(item.children).find(
    (c) =>
      c.localName === "chapters" &&
      c.namespaceURI === "http://podlove.org/simple-chapters",
  );
  if (!chapters) return;
  const entries = Array.from(chapters.children)
    .slice(0, 1000)
    .flatMap((c) => {
      if (c.localName !== "chapter" || c.namespaceURI !== chapters.namespaceURI)
        return [];
      const time = parseTime(c.getAttribute("start") ?? "");
      const text = clean(c.getAttribute("title"));
      return time !== undefined && text ? [{ time, text }] : [];
    });
  if (entries.length) return entries.sort((a, b) => a.time - b.time);
}
export class FeedUrlError extends Error {}
// Private imports never resolve relative URLs against a membership link.
function privateAudio(raw: string) {
  const safe = https(raw);
  if (!safe || /[%?#\\]/.test(raw)) return;
  const link = new URL(safe);
  if (/auth|key|signature|password|session|credential|token/i.test(link.hostname)) return;
  // Content-addressed audio may have a SHA-256 filename.
  if (/^\/[a-f0-9]{64}(?:\.[a-z0-9]{1,5})?$/i.test(link.pathname) &&
      publicUrl(link.origin)) return safe;
  // Avoid opaque directory segments, relative sources and signed paths.
  if (!/^\/[a-z0-9_.-]+\.(?:mp3|m4a|mp4|aac|ogg|opus|wav|flac|webm)$/i.test(link.pathname) ||
      /auth|key|signature|password|session|credential/i.test(link.hostname + link.pathname)) return;
  return publicUrl(safe);
}

function privateCredentials(channel: Element) {
  // Also drop labels that repeat a credential outside its original link.
  const secrets = new Set<string>();
  for (const node of channel.getElementsByTagName("*")) {
    const raw = node.getAttribute("href") || node.getAttribute("url") ||
      (["link", "guid", "id"].includes(node.localName) && node.textContent);
    if (!raw) continue;
    try {
      const u = new URL(raw, "https://invalid.example");
      for (const value of [u.username, u.password, u.hash.slice(1), ...u.searchParams.values()])
        if (value) secrets.add(value);
      const path = decodeURIComponent(u.pathname).split("/");
      // Even a discarded signed enclosure may repeat a key in chapter text.
      if (node.localName === "enclosure" || node.getAttribute("rel") === "enclosure") path.pop();
      for (const segment of path) if (segment.length >= 6) secrets.add(segment);
      if (secrets.size > 1024) break;
    } catch { /* Opaque IDs and relative links are discarded. */ }
  }
  if (secrets.size > 1024) throw Error("Too many links in this private feed.");
  return (text: string) => {
    for (const secret of secrets) if (text.includes(secret)) return true;
    return false;
  };
}

export function parseFeed(raw: string, url: string, imported: boolean | "private" = false, directory?: string | null): Feed {
  const local = imported === "private";
  const limit = 2 * 1024 * 1024;
  if (imported && (raw.length > limit || new TextEncoder().encode(raw).length > limit))
    throw Error("Paste a feed no larger than 2 MB.");
  const root = xml(raw);
  const channel =
    root.localName === "feed"
      ? root
      : root.localName === "rss" && child(root, "channel");
  if (!channel) throw Error("Paste a complete RSS or Atom feed.");
  if (imported && !local) {
    const self = Array.from(channel.children).find(
      (c) => c.localName === "link" && c.getAttribute("rel") === "self",
    )?.getAttribute("href");
    if (!self && !url)
      throw new FeedUrlError("This feed has no self link. Enter its original HTTPS feed URL.");
    const origin = publicUrl(self || url, true);
    if (!origin)
      throw new FeedUrlError("Use a public HTTPS feed URL without credentials, query parameters or fragments.");
    if (url && https(url) !== origin)
      throw new FeedUrlError("The feed’s self link does not match the original feed URL.");
    url = origin;
  }
  // Keep the subscription keyed to the URL the listener chose. A public
  // feed can supply a canonical document location for relative references.
  const selfLink = !imported && Array.from(channel.children).find(
    e => e.localName === "link" && e.getAttribute("rel") === "self",
  )?.getAttribute("href");
  const canonical = (selfLink && publicUrl(selfLink)) ||
    (!imported && directory?.endsWith("/") && publicUrl(directory));
  const resolve = (el: Element | undefined | null, raw?: string | null) => {
    if (imported) return https(raw, url);
    const ancestors: Element[] = [];
    for (let node = el; node; node = node.parentElement) ancestors.push(node);
    let base: string | undefined = canonical || url;
    for (const node of ancestors.reverse()) {
      const declared = node.getAttribute("xml:base");
      if (!declared) continue;
      const candidate = https(declared, base);
      base = candidate && publicUrl(candidate);
    }
    return https(raw, base);
  };
  const containsCredential = local ? privateCredentials(channel) : undefined;
  const label = (text: string) =>
    containsCredential && (/[<>@%=?#/\\]|[a-z0-9_-]{32,}/i.test(text) || containsCredential(text))
      ? "" : text;
  const show = label(clean(simple(channel, "title"))) || (local ? "Private podcast" : new URL(url).hostname);
  if (local && url && !/^import:private:[a-f0-9]{32}$/.test(url))
    throw Error("Choose a private show to refresh.");
  const feed: Feed = {
    id: local
      ? url || "import:private:" + hex.encode(crypto.getRandomValues(new Uint8Array(16)))
      : (imported ? "import:" : "rss:") + url,
    title: show,
    episodes: [],
  };
  if (!local) {
    feed.description = clean(simple(channel, "description") || simple(channel, "subtitle"), 1500)
      .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() || undefined;
  }
  // Only a fetched public feed may supply links or remote artwork for a show.
  if (!imported) {
    const art = child(channel, "image") ?? child(channel, "logo");
    if (art) feed.image = resolve(art, art.getAttribute("href") || simple(art, "url") || art.textContent);
    const page = Array.from(channel.children).find(
      el => el.localName === "link" && [null, "alternate"].includes(el.getAttribute("rel")),
    );
    const website = resolve(page, page?.getAttribute("href") || page?.textContent);
    if (website && website !== url) feed.website = publicUrl(website);
  }
  const seen = new Set<string>();
  for (const item of Array.from(channel.children)
    .filter((c) => ["item", "entry"].includes(c.localName))
    .slice(0, 200)) {
    const links = Array.from(item.children);
    const enclosures = links.filter(
      (c) =>
        c.localName === "enclosure" ||
        (c.localName === "link" && c.getAttribute("rel") === "enclosure"),
    );
    if (local) {
      for (const enclosure of enclosures) {
        const audio = privateAudio(enclosure.getAttribute("url") || enclosure.getAttribute("href") || "");
        // A hash-only enclosure needs its declared format. Keep only known
        // media types, never free-form parameters, URLs or publisher metadata.
        const mime = enclosure.getAttribute("type")?.split(";", 1)[0]?.trim().toLowerCase() || undefined;
        if (!audio || containsCredential?.(audio)) continue;
        if (mime ? !/^audio\/(?:mp4|mpeg|mp3|aac|m4a|x-m4a|ogg|opus|wav|flac|webm)$/.test(mime)
          : !/\.(?:mp3|m4a|aac|ogg|opus|wav|flac|webm)$/i.test(new URL(audio).pathname)) continue;
        const title = label(clean(simple(item, "title"))) || "Untitled episode";
        const id = JSON.stringify([feed.id, audio, title]);
        if (seen.has(id)) break;
        seen.add(id);
        // Explicit allowlist. Never retain XML, GUIDs, publisher links or remote extras.
        feed.episodes.push({
          id, showId: feed.id, show, title, audio, mime,
          description: "", published: 0,
          duration: parseTime(simple(item, "duration")),
          embeddedChapters: podloveChapters(item)?.filter((c) => label(c.text)),
        });
        break;
      }
      continue;
    }
    const sources = enclosures
      .map((c) => ({
        url: resolve(c, c.getAttribute("url") || c.getAttribute("href")),
        mime: c.getAttribute("type") || undefined,
      }))
      .filter((s) => s.url && (!s.mime || s.mime.startsWith("audio/")));
    const source = sources[0];
    if (!source?.url) continue;
    const pageEl = links.find(
      (c) =>
        c.localName === "link" &&
        ["alternate", null].includes(c.getAttribute("rel")),
    );
    const page = resolve(pageEl, pageEl?.getAttribute("href") || pageEl?.textContent);
    const guid =
      simple(item, "guid") || simple(item, "id") || page || source.url;
    const id = JSON.stringify([feed.id, guid]);
    if (seen.has(id)) continue;
    seen.add(id);
    const art = child(item, "image") || child(channel, "image");
    feed.episodes.push({
      id,
      showId: feed.id,
      show,
      title: clean(simple(item, "title")) || "Untitled episode",
      audio: source.url,
      mime: source.mime,
      alternatives: sources
        .slice(1)
        .flatMap((s) => (s.url ? [{ url: s.url, mime: s.mime }] : [])),
      feed: url,
      itemGuid: simple(item, "guid") || undefined,
      page,
      // Pasted XML is unverified. Never request artwork on preview or restore.
      image: imported
        ? undefined
        : resolve(art, art?.getAttribute("href") || (art && simple(art, "url"))),
      description: clean(
        simple(item, "description") || simple(item, "summary"),
        1500,
      )
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " "),
      published: Math.floor(
        (Date.parse(simple(item, "pubdate") || simple(item, "published")) ||
          0) / 1000,
      ),
      duration: parseTime(simple(item, "duration")),
      embeddedChapters: podloveChapters(item),
      chapters: resolve(child(item, "chapters"), child(item, "chapters")?.getAttribute("url")),
      transcript: resolve(child(item, "transcript"), child(item, "transcript")?.getAttribute("url")),
    });
  }
  if (local && !feed.episodes.length)
    throw Error("Private imports need public HTTPS audio without access keys. No episodes were imported.");
  if (imported && !feed.episodes.length)
    throw Error("This feed has no playable HTTPS audio episodes.");
  return feed;
}
function shareableRelay(value: string): boolean {
  try {
    // Only publish a bare secure origin. Checking the original text also
    // rejects path credentials hidden by URL normalization (e.g. /key/..).
    const relay = new URL(value);
    return relay.protocol === "wss:" &&
      (value === relay.origin || value === relay.origin + "/");
  } catch {
    return false;
  }
}
const eventKey = /^nostr:([a-f0-9]{64})$/;
export type ShowInfo = {
  id: string;
  title: string;
  image?: string;
  description?: string;
  website?: string;
  hosts: string[];
};

function label(ev: NostrEvent, key: string) {
  return clean(ev.tags.find(tag => tag[0] === key)?.[1], 2048);
}

export function showInfo(ev: NostrEvent): ShowInfo {
  const hosts = new Set<string>();
  let website: string | undefined;
  for (const [key, value, role] of ev.tags) {
    if (!value) continue;
    if (key === "website") website ??= publicUrl(value);
    if (key === "p" && role === "host" && /^[a-f0-9]{64}$/.test(value)) hosts.add(value);
  }
  return {
    id: "nostr:" + ev.pubkey,
    title: label(ev, "title") || "Nostr podcast",
    image: https(label(ev, "image")),
    description: label(ev, "description") || undefined,
    website,
    hosts: [...hosts],
  };
}

export function nostrEpisodes(
  events: RelayEventResult[],
  shows: NostrEvent[],
): Episode[] {
  const names = new Map<string, NostrEvent>();
  for (const s of [...shows]
    .filter((s) => s.kind === 10154)
    .sort((a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id)))
    if (!names.has(s.pubkey)) names.set(s.pubkey, s);
  const episodes = new Map<string, Episode>();
  for (const { event: ev, sidecar } of [...events].sort(
    (a, b) =>
      b.event.created_at - a.event.created_at ||
      a.event.id.localeCompare(b.event.id),
  )) {
    if (
      (ev.kind !== 54 && ev.kind !== 1) ||
      !/^[a-f0-9]{64}$/.test(ev.id) ||
      !/^[a-f0-9]{64}$/.test(ev.pubkey)
    )
      continue;
    const relayHint = sidecar?.relayHints?.find(shareableRelay);
    const previous = episodes.get(ev.id);
    if (previous) {
      previous.relayHint ??= relayHint;
      continue;
    }
    const sources = ev.tags
      .filter((t) => t[0] === "audio")
      .flatMap((t) => {
        const url = https(t[1]);
        return url ? [{ url, mime: t[2] || undefined }] : [];
      });
    // Some podcast publishers announce each episode as a titled audio note.
    const lines = ev.content
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim());
    if (ev.kind === 1) {
      const url = https(lines[1]);
      if (
        !url ||
        !lines[0] ||
        !/\.(mp3|m4a|aac|ogg|opus|wav)$/i.test(new URL(url).pathname)
      )
        continue;
      sources.splice(0, sources.length, { url, mime: undefined });
    }
    const source = sources[0];
    if (!source) continue;
    const show = names.get(ev.pubkey);
    const title =
      clean(label(ev, "title") || (ev.kind === 1 ? lines[0] : "")) ||
      "Untitled episode";
    let description = label(ev, "description") || ev.content;
    if (ev.kind === 1) {
      const [first, second, ...notes] = description.trim().split(/\r?\n/);
      if (first?.trim() === title && https(second) === source.url)
        description = notes.join("\n");
    }
    episodes.set(ev.id, {
      id: "nostr:" + ev.id,
      showId: "nostr:" + ev.pubkey,
      relayHint,
      show: (show && label(show, "title")) || "Nostr podcast",
      title,
      audio: source.url,
      mime: source.mime,
      alternatives: sources.slice(1),
      image: https(label(ev, "image") || (show && label(show, "image"))),
      description: clean(description, 1500),
      published: ev.created_at,
      duration: parseTime(label(ev, "duration")),
      chapters: https(label(ev, "chapters")),
      transcript: https(label(ev, "transcript")),
    });
  }
  return [...episodes.values()];
}
export function shareRef(ep: Episode): string | undefined {
  if (ep.showId?.startsWith("import:")) return;
  if (eventKey.test(ep.id))
    return (
      "nostr:" +
      bech32.encode("note", bech32.toWords(hex.decode(ep.id.slice(6))))
    );
  if (
    !ep.page ||
    !ep.feed ||
    ep.page === ep.audio ||
    ep.page === ep.feed ||
    ep.alternatives?.some((a) => a.url === ep.page)
  )
    return;
  if (!publicUrl(ep.feed) || !publicUrl(ep.page)) return;
  return ep.page;
}
export function publicReferenceTags(ep: Episode): string[][] {
  const eventId = eventKey.exec(ep.id)?.[1];
  if (eventId) {
    // NIP-F4 signs kind 54 with the show key. Existing libraries retain it in showId.
    const author = eventKey.exec(ep.showId)?.[1];
    const relay =
      ep.relayHint && shareableRelay(ep.relayHint) ? ep.relayHint : "";
    const quote = ["q", eventId];
    if (relay || author) quote.push(relay);
    if (author) quote.push(author);
    return [quote];
  }
  if (
    !shareRef(ep) ||
    !ep.itemGuid ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(ep.itemGuid)
  )
    return [];
  return [
    ["i", "podcast:item:guid:" + ep.itemGuid],
    ["k", "podcast:item:guid"],
  ];
}
export function parsePassages(
  raw: string,
  kind: "chapters" | "transcript",
): Passage[] {
  if (kind === "chapters") {
    const data = JSON.parse(raw);
    if (!Array.isArray(data.chapters))
      throw Error("This chapter list is unreadable.");
    return data.chapters
      .slice(0, 1000)
      .filter(
        (c: any) =>
          c &&
          Number.isFinite(c.startTime) &&
          c.startTime >= 0 &&
          typeof c.title === "string",
      )
      .map((c: any) => ({ time: c.startTime, text: clean(c.title) }))
      .sort((a: Passage, b: Passage) => a.time! - b.time!);
  }
  const lines = raw
    .replaceAll("\r", "")
    .trim()
    .split(/\n\s*\n/);
  if (lines.length > 5000) throw Error("Use a shorter transcript with at most 5,000 passages.");
  const cues: Passage[] = [];
  for (const block of lines) {
    const parts = block.split("\n"),
      idx = parts.findIndex((line) => line.includes("-->"));
    if (idx < 0) continue;
    const time = parseTime(parts[idx]!.split("-->")[0]!.trim());
    const text = parts
      .slice(idx + 1)
      .join(" ")
      .replace(/<[^>]*>/g, "")
      .trim();
    if (time !== undefined && text)
      cues.push({ time, text });
  }
  if (cues.length) return cues;
  if (/^WEBVTT|-->/i.test(raw.trim()) || /^\s*</.test(raw))
    throw Error("This transcript format is unavailable.");
  return lines.filter(Boolean).map((text) => ({ text: text.trim() }));
}
