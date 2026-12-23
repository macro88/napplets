import type { Episode } from "./catalog.ts";
import { isFinished, isFirstVisit, isStarted, type Library } from "./library.ts";

export type TopChoice =
  | { kind: "continue"; episode: Episode; position: number }
  | { kind: "new"; episode: Episode }
  | { kind: "start"; episode: Episode };

export function chooseTop(
  lib: Library, find: (id: string) => Episode | undefined,
  followedNew: Episode[], starters: Episode[],
): TopChoice | null {
  if (!isFirstVisit(lib)) {
    const recent = Object.keys(lib.positions).reverse();
    for (const id of [lib.current, lib.returning, ...recent]) {
      if (!id || isFinished(lib, id)) continue;
      const position = lib.positions[id];
      if (position === undefined || position <= 0) continue;
      const episode = find(id);
      if (episode) return {kind: "continue", episode, position};
    }
    const newest = followedNew.filter(ep => !isStarted(lib, ep.id))
      .sort((a, b) => b.published - a.published)[0];
    if (newest) return {kind: "new", episode: newest};
  }
  const starter = starters.find(ep => !isStarted(lib, ep.id));
  return starter ? {kind: "start", episode: starter} : null;
}

export type HomeTab = "shared" | "new" | "explore";

export function homeTabs(options: { identity: boolean; following: boolean; sharedCount: number }): HomeTab[] {
  const tabs: HomeTab[] = [];
  if (options.identity && options.sharedCount > 0) tabs.push("shared");
  if (options.following) tabs.push("new");
  tabs.push("explore");
  return tabs;
}

export function openingTab(tabs: HomeTab[], saved: HomeTab | undefined, hasNew: boolean): HomeTab {
  if (saved && tabs.includes(saved)) return saved;
  if (hasNew && tabs.includes("new")) return "new";
  return tabs.includes("shared") ? "shared" : "explore";
}

export function lengthLabel(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function timeLeftLabel(duration: number, position: number): string {
  return lengthLabel(duration - position) + " left";
}

export function ageLabel(published: number, now: number): string {
  const date = new Date(published * 1000);
  if (!published || !Number.isFinite(date.getTime())) return "";
  const age = now - published;
  if (age < 60) return "now";
  if (age < 3600) return Math.floor(age / 60) + " min ago";
  if (age < 86400) return Math.floor(age / 3600) + " h ago";
  if (age < 7 * 86400) return Math.floor(age / 86400) + " d ago";
  const differentYear = date.getUTCFullYear() !== new Date(now * 1000).getUTCFullYear();
  return date.toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: differentYear ? "numeric" : undefined, timeZone: "UTC",
  });
}

export function metaLine(parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join(" · ");
}
