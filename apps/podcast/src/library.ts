import { storage } from "@napplet/sdk";
import type { Episode } from "./catalog.ts";

export interface Moment {
  id: string;
  time: number;
}
export interface Library {
  version: 1;
  episodes: Record<string, Episode>;
  followed: Record<string, string>;
  queue: string[];
  current: string | null;
  returning: string | null;
  positions: Record<string, number>;
  bookmarks: Moment[];
  wifi: boolean;
}
export const initial = (): Library => ({
  version: 1,
  episodes: {},
  followed: {},
  queue: [],
  current: null,
  returning: null,
  positions: {},
  bookmarks: [],
  wifi: false,
});
const key = "podcast.library.v1";
export function move(queue: string[], id: string, by: number) {
  const i = queue.indexOf(id),
    j = i + by;
  if (i >= 0 && j >= 0 && j < queue.length) {
    queue.splice(i, 1);
    queue.splice(j, 0, id);
  }
}
export function lineUp(lib: Library, ep: Episode, first = false) {
  if (ep.id === lib.current || ep.id === lib.returning) return;
  lib.episodes[ep.id] = ep;
  lib.queue = lib.queue.filter((id) => id !== ep.id);
  if (first) lib.queue.unshift(ep.id);
  else lib.queue.push(ep.id);
}
export class LibraryStore {
  data: Library = initial();
  private writes = Promise.resolve();
  private ready = false;
  async load() {
    const raw = await storage.getItem(key);
    if (raw !== null) {
      const data = JSON.parse(raw) as Library;
      if (
        data.version !== 1 ||
        !data.episodes ||
        !Array.isArray(data.queue) ||
        !data.positions ||
        !Array.isArray(data.bookmarks) ||
        !data.followed ||
        Object.entries(data.episodes).some(
          ([id, ep]) =>
            !ep ||
            ep.id !== id ||
            typeof ep.title !== "string" ||
            typeof ep.show !== "string" ||
            typeof ep.audio !== "string" ||
            (ep.duration !== undefined && !Number.isFinite(ep.duration)),
        ) ||
        Object.values(data.positions).some(
          (position) => !Number.isFinite(position) || position < 0,
        ) ||
        data.bookmarks.some(
          (moment) =>
            !moment || !Number.isFinite(moment.time) || moment.time < 0,
        )
      )
        throw Error(
          "This saved library could not be opened. Your saved copy has been preserved.",
        );
      this.data = data;
    }
    this.ready = true;
  }
  refreshEpisodes(episodes: Episode[]): Promise<void> {
    return this.change((lib) => {
      let changed = false;
      for (const episode of episodes) {
        const saved = lib.episodes[episode.id];
        if (saved && JSON.stringify(saved) !== JSON.stringify(episode)) {
          lib.episodes[episode.id] = episode;
          changed = true;
        }
      }
      if (!changed) return false;
    });
  }
  change(
    edit: (lib: Library) => void | false,
    activate?: () => Promise<void>,
  ): Promise<void> {
    const work = this.writes.then(async () => {
      if (!this.ready)
        throw Error(
          "Library storage is unavailable. Reopen Podcast after allowing storage.",
        );
      const copy = structuredClone(this.data);
      if (edit(copy) === false) return;
      // Keep only episodes which the listener can return to.
      const keep = new Set([
        copy.current,
        copy.returning,
        ...copy.queue,
        ...copy.bookmarks.map((m) => m.id),
        ...Object.keys(copy.positions),
      ]);
      for (const id of Object.keys(copy.episodes))
        if (!keep.has(id)) delete copy.episodes[id];
      const raw = JSON.stringify(copy);
      if (new TextEncoder().encode(raw).length > 245760)
        throw Error(
          "Your library is full. Remove a queue entry or bookmark and try again.",
        );
      await storage.setItem(key, raw);
      // A new source can preempt the old native player as soon as it opens.
      // Reserve the full new listening plan before giving the shell that opportunity.
      if (activate) {
        try {
          await activate();
        } catch (error) {
          try {
            await storage.setItem(key, JSON.stringify(this.data));
          } catch {
            this.data = copy;
            throw Error(
              "The episode could not open and the previous listening plan could not be restored. Check your queue before retrying.",
            );
          }
          throw error;
        }
      }
      this.data = copy;
    });
    this.writes = work.catch(() => {});
    return work;
  }
}
