import type { Episode } from "./catalog.ts";
import type { Library } from "./library.ts";
import { lengthLabel } from "./home.ts";

export function queueTotal(episodes: Episode[]): number | null {
  if (!episodes.length) return null;
  let total = 0;
  for (const { duration } of episodes) {
    if (!duration || !Number.isFinite(duration) || duration < 0) return null;
    total += duration;
  }
  return total;
}

export function totalLabel(seconds: number): string {
  return "about " + lengthLabel(seconds) + " in all";
}

export function queueBadge(lib: Library): number {
  return lib.queue.length + (lib.returning ? 1 : 0);
}
