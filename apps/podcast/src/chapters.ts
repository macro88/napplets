import type { Passage } from "./catalog.ts";

export type Segment = { start: number; end: number; title: string };

export function chapterSegments(chapters: Passage[], duration: number): Segment[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const times = new Map<number, string>();
  for (const {time, text} of chapters) {
    if (time === undefined || !Number.isFinite(time) || time < 0 || time >= duration || times.has(time)) continue;
    times.set(time, text);
  }
  if (times.size < 2) return [];
  const sorted = [...times].sort(([a], [b]) => a - b);
  return sorted.map(([start, title], i) => ({start, title, end: sorted[i + 1]?.[0] ?? duration}));
}

export function chapterAt(segments: Segment[], position: number): number {
  return segments.findIndex(({start, end}, i) =>
    position >= start && (position < end || (i === segments.length - 1 && position === end)),
  );
}
