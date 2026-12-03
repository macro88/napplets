import type { NostrEvent } from "@napplet/sdk";

export const keyPattern = /^[0-9a-f]{64}$/;
export const fields = {
  name: "Username",
  display_name: "Display name",
  about: "Bio",
  website: "Website",
  nip05: "NIP-05 identifier",
  lud16: "Lightning address",
  picture: "Avatar URL",
  banner: "Banner URL",
} as const;
export type Field = keyof typeof fields;
export type Metadata = Record<string, unknown>;
export function metadata(event?: NostrEvent): Metadata {
  if (!event) return {};
  const obj = JSON.parse(event.content);
  if (!obj || typeof obj !== "object" || Array.isArray(obj))
    throw Error("Unreadable profile metadata.");
  return obj;
}
export function value(meta: Metadata, field: string) {
  return typeof meta[field] === "string" ? (meta[field] as string) : "";
}
export function latest(events: NostrEvent[]) {
  return [...events].sort(
    (a, b) => b.created_at - a.created_at || a.id.localeCompare(b.id),
  )[0];
}
export function safeUrl(input: string, protocols = ["https:", "http:"]) {
  try {
    const url = new URL(input);
    if (protocols.includes(url.protocol) && !url.username && !url.password)
      return url.href;
  } catch {
    // The field may contain plain text instead of an absolute URL.
  }
  return "";
}
export const resourceUrl = (url: string) =>
  safeUrl(url, ["https:", "http:", "blossom:"]);
export type Role = "both" | "read" | "write";
export type RelayRow = { url: string; role: Role };
function managed(tag: string[]) {
  return (
    tag[0] === "r" &&
    !!safeUrl(tag[1] || "", ["wss:", "ws:"]) &&
    (tag.length === 2 ||
      (tag.length === 3 && ["read", "write"].includes(tag[2] || "")))
  );
}
export function relayRows(tags: string[][]) {
  const rows = new Map<string, Role>();
  for (const t of tags.filter(managed)) {
    const url = safeUrl(t[1]!, ["wss:", "ws:"]);
    const role = (t[2] || "both") as Role;
    rows.set(url, rows.has(url) && rows.get(url) !== role ? "both" : role);
  }
  return [...rows].map(([url, role]) => ({ url, role }));
}
export function relayTags(rows: RelayRow[], original: string[][]) {
  return [
    ...original.filter((t) => !managed(t)),
    ...rows.map((r) =>
      r.role === "both" ? ["r", r.url] : ["r", r.url, r.role],
    ),
  ];
}
export function relayChanges(before: RelayRow[], after: RelayRow[]) {
  const changes: string[] = [];
  for (const row of after) {
    const old = before.find((r) => r.url === row.url);
    if (!old) changes.push("Add " + row.url + " · " + row.role);
    else if (old.role !== row.role)
      changes.push(row.url + " · " + old.role + " → " + row.role);
  }
  for (const row of before)
    if (!after.some((r) => row.url === r.url))
      changes.push("Remove " + row.url);
  return changes;
}
export function isReply(event: NostrEvent) {
  const refs = event.tags.filter(
    (t) => t[0] === "e" && keyPattern.test(t[1] ?? ""),
  );
  return (
    refs.some((t) => t[3] === "reply" || t[3] === "root") ||
    (refs.length > 0 && refs.every((t) => !t[3]))
  );
}
export function mediaItems(event: NostrEvent) {
  const items = new Map<string, "image" | "video">();
  function add(raw: string, mime = "") {
    const url = resourceUrl(raw);
    if (!url) return;
    const path = new URL(url).pathname;
    if (mime.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(path))
      items.set(url, "video");
    else if (
      mime.startsWith("image/") ||
      /\.(png|jpe?g|gif|webp|avif)$/i.test(path)
    )
      items.set(url, "image");
  }
  for (const tag of event.tags.filter((t) => t[0] === "imeta")) {
    const field = (k: string) =>
      tag.find((s) => s.startsWith(k + " "))?.slice(k.length + 1) ?? "";
    add(field("url"), field("m"));
  }
  for (const match of event.content.matchAll(/https?:\/\/[^\s<>"\]]+/g))
    add(match[0].replace(/[).,;]+$/, ""));
  return [...items].map(([url, type]) => ({ url, type }));
}
