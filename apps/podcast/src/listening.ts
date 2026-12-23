import type { Episode } from "./catalog.ts";
import { markFinished, type Library } from "./library.ts";

export type Snapshot = {
  revision?: string; index?: number; ready: boolean; rate: number; sleep: string;
  saved: boolean; fast: boolean; download: number; waiting?: boolean;
};
export type DownloadStatus = {
  revision: string; state: "working" | "interrupted" | "completed" | "cancelled"; completed: number; index: number;
  savedMask?: number;
};
type Preview = {
  planVersion: number;
  independentSaveVersion?: number;
  saveStatus?(revision: string): Promise<DownloadStatus | null>;
  cancelSave?(revision: string): Promise<DownloadStatus | null>;
  feedBase?(url: string): Promise<string | null>;
  recover?(revision: string): Promise<{revision:string; index:number; position:number} | null>;
  cancelNext(id: string): void;
  watch(id: string, callback: (value: Snapshot) => void): {close():void};
  setRate(id: string, rate: number): void;
  setSleep(id: string, mode: string): void;
};

export function preview() {
  const host = window as Window & {napplet?: {media?: {experimentalListening?: Preview}}};
  const api = host.napplet?.media?.experimentalListening;
  return api?.planVersion === 1 ? api : undefined;
}

export function sequence(l: Library, first: Episode) {
  const list = [first];
  for (const id of [l.returning, ...l.queue]) {
    if (!id || id === first.id) continue;
    const next = l.episodes[id];
    if (!next || list.length === 4 || list.some(e => e.audio === next.audio)) break;
    list.push(next);
  }
  return list;
}

export function plan(l: Library, episodes: Episode[], mode: "play"|"save"|"wifi"|"remove", startAt = 0) {
  const revision = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
  return {revision, mode, items: episodes.map((e, index) => ({
    url: e.audio, title: Array.from(e.title).slice(0,60).join(""), artist: Array.from(e.show).slice(0,60).join(""),
    position: Math.min(index ? l.positions[e.id] ?? 0 : startAt, 43200), rate: l.rates?.[e.showId] ?? 1,
  }))};
}

// Apply one cumulative receipt after suspension, even if multiple tracks ended.
export function advancePlan(l: Library, episodes: Episode[], from: number, to: number) {
  const target = episodes[to];
  if (to <= from || !target || episodes[from]?.id !== l.current) return false;
  const remaining = [l.returning, ...l.queue].filter(Boolean);
  for (let i = from + 1; i <= to; i++) {
    const e = episodes[i]!;
    if (remaining[i-from-1] !== e.id || l.episodes[e.id]?.audio !== e.audio) return false;
  }
  for (const e of episodes.slice(from, to)) {
    delete l.positions[e.id];
    markFinished(l, e.id);
  }
  const used = new Set(episodes.slice(from + 1, to + 1).map(e => e.id));
  if (l.returning && used.has(l.returning)) l.returning = null;
  l.queue = l.queue.filter(id => !used.has(id));
  l.current = target.id;
  return true;
}
