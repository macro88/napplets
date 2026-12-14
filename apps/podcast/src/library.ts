import { storage } from "@napplet/sdk";
import type { Episode, Feed } from "./catalog.ts";

export interface Moment {
  id: string;
  time: number;
}
export interface Library {
  version: 1;
  episodes: Record<string, Episode>;
  followed: Record<string, string>;
  imported?: Record<string, string[]>;
  queue: string[];
  current: string | null;
  returning: string | null;
  positions: Record<string, number>;
  bookmarks: Moment[];
  wifi: boolean;
  rates?: Record<string, number>;
  offline?: string[];
  pendingDownloads?: string[];
  pendingWifi?: string[];
  previousCopies?: Episode[];
  recovery?: {revision: string; ids: string[]; index: number};
}
// Retain just enough to ask the shell to delete an obsolete enclosure.
export function rememberCopy(lib: Library, ep: Episode) {
  const {id, audio, title, showId, show, published} = ep;
  const copies = lib.previousCopies ??= [];
  if (!copies.some(item => item.audio === audio))
    copies.push({id, audio, title, showId, show, published, description: ""});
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
// Keep the current imported listing separate from removed episodes that
// still belong to the queue, playback history or bookmarks.
export function retainImport(lib: Library, feed: Feed) {
  lib.followed[feed.id] = feed.title;
  lib.imported ??= {};
  lib.imported[feed.id] = feed.episodes.map((e) => e.id);
  for (const e of feed.episodes) lib.episodes[e.id] = e;
}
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
        (data.previousCopies !== undefined && (!Array.isArray(data.previousCopies) ||
          data.previousCopies.some(item => !item || typeof item.audio !== "string" ||
            typeof item.title !== "string" || typeof item.show !== "string"))) ||
        [data.offline, data.pendingDownloads, data.pendingWifi].some(ids => ids !== undefined &&
          (!Array.isArray(ids) || ids.some(id => typeof id !== "string" || !data.episodes[id]))) ||
        (data.rates !== undefined && (!data.rates || typeof data.rates !== "object" ||
          Object.values(data.rates).some(rate => ![1,1.25,1.5,2].includes(rate)))) ||
        Object.entries(data.imported ?? {}).some(
          ([showId, ids]) =>
            !showId.startsWith("import:") ||
            !data.followed[showId] ||
            !Array.isArray(ids) ||
            ids.some((id) => data.episodes[id]?.showId !== showId),
        ) ||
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
      const plan = data.recovery;
      if (plan && (!/^[a-f0-9]{32}$/.test(plan.revision) || !Array.isArray(plan.ids) ||
          !Number.isInteger(plan.index) || plan.index < 0 || plan.index >= plan.ids.length ||
          plan.ids.length > 4 || plan.ids[plan.index] !== data.current ||
          plan.ids.slice(plan.index).some(id => typeof id !== "string" || !Object.hasOwn(data.episodes, id))))
        delete data.recovery;
      this.data = data;
    }
    this.ready = true;
  }
  settled() { return this.writes; }
  refreshEpisodes(feed: Feed): Promise<void> {
    return this.change((lib) => {
      if (feed.id.startsWith("import:") && lib.followed[feed.id]) {
        retainImport(lib, feed);
        return;
      }
      let changed = false;
      for (const episode of feed.episodes) {
        const saved = lib.episodes[episode.id];
        if (saved && JSON.stringify(saved) !== JSON.stringify(episode)) {
          lib.episodes[episode.id] = episode;
          changed = true;
        }
      }
      if (!changed) return false;
    });
  }
  saveProgress(id: string, position: number) {
    return this.change((l) => {
      if (!l.episodes[id] || l.positions[id] === position) return false;
      l.positions[id] = position;
    }, undefined, true);
  }
  change(
    edit: (lib: Library) => void | false,
    activate?: () => Promise<void>,
    retryProgress = false,
  ): Promise<void> {
    const work = this.writes.then(async () => {
      if (!this.ready)
        throw Error(
          "Library storage is unavailable. Reopen Podcast after allowing storage.",
        );
      const copy = structuredClone(this.data);
      if (edit(copy) === false) return;
      // A refreshed feed may keep the GUID and rotate the enclosure URL.
      const unchanged = (id: string) => !this.data.episodes[id] ||
        this.data.episodes[id].audio === copy.episodes[id]?.audio;
      for (const id of copy.offline ?? []) {
        if (!unchanged(id)) rememberCopy(copy, this.data.episodes[id]!);
      }
      if (copy.offline) copy.offline = copy.offline.filter(unchanged);
      if (copy.pendingDownloads) copy.pendingDownloads = copy.pendingDownloads.filter(unchanged);
      if (copy.pendingWifi) copy.pendingWifi = copy.pendingWifi.filter(id => copy.pendingDownloads?.includes(id));
      // Keep only episodes which the listener can return to.
      const keep = new Set([
        copy.current,
        copy.returning,
        ...copy.queue,
        ...(copy.offline ?? []),
        ...(copy.pendingDownloads ?? []),
        ...Object.values(copy.imported ?? {}).flat(),
        ...copy.bookmarks.map((m) => m.id),
        ...Object.keys(copy.positions),
      ]);
      for (const id of Object.keys(copy.episodes))
        if (!keep.has(id)) delete copy.episodes[id];
      if (copy.recovery && (copy.recovery.ids[copy.recovery.index] !== copy.current ||
          copy.recovery.ids.slice(copy.recovery.index).some(id => !copy.episodes[id] || !unchanged(id))))
        delete copy.recovery;
      let raw = JSON.stringify(copy);
      // Prioritize playable sources, chapter times and listener state over
      // long show notes when a large import would otherwise prevent saving.
      if (copy.imported && new TextEncoder().encode(raw).length > 245760) {
        for (const id of Object.values(copy.imported).flat()) {
          const episode = copy.episodes[id];
          if (episode?.description) copy.episodes[id] = { ...episode, description: "" };
        }
        raw = JSON.stringify(copy);
      }
      if (new TextEncoder().encode(raw).length > 245760)
        throw Error(
          "Library full. Unfollow an imported show or try a feed with fewer episodes.",
        );
      try {
        await storage.setItem(key, raw);
      } catch (error) {
        if (!retryProgress) throw error;
        // Stay inside the write queue so a late retry can never undo a
        // newer seek, completion or episode switch. No repeat activation.
        await new Promise(resolve => setTimeout(resolve, 250));
        await storage.setItem(key, raw);
      }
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
