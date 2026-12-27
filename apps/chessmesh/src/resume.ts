import { validId, type Game } from './model.ts';

// Keep the direct message small, even with years of history. Older games
// can always be opened from History. No positions, transcripts or names travel here.
const limit = 16;
export type SavedGame = [id: string, plies: number];
export type Resumption = { id: string; compare: boolean };

export function unfinished(games: Game[], peer: string): SavedGame[] {
  return games
    .filter((g) => g.mode === 'nearby' && !g.result && !g.void && g.peer === peer)
    .slice(0, limit)
    .map((g) => [g.id, g.line.length]);
}

function validList(value: unknown): value is SavedGame[] {
  return (
    Array.isArray(value) &&
    value.length <= limit &&
    value.every(
      (v) =>
        Array.isArray(v) && v.length === 2 && validId(v[0]) && Number.isSafeInteger(v[1]) && v[1] >= 0,
    ) &&
    new Set(value.map(([id]) => id)).size === value.length
  );
}

/** The newest shared game by combined position in the two libraries, with a
 * stable tie-break independent of which phone asks first. Counts are hints only.
 * The normal sync still checks the full move history when someone taps Continue. */
export function resumption(ours: SavedGame[], theirs: unknown): Resumption | undefined {
  // Alpha.4 didn't advertise saves. Keep its shortcut without asserting a shared count.
  if (theirs === undefined && ours[0]) return { id: ours[0][0], compare: true };
  if (!validList(theirs)) return;
  let best: Resumption | undefined, rank = Infinity;
  for (const [i, [id, count]] of ours.entries()) {
    const j = theirs.findIndex(([other]) => other === id);
    if (j < 0 || i + j > rank || (i + j === rank && best && id >= best.id)) continue;
    rank = i + j;
    best = { id, compare: count !== theirs[j]![1] };
  }
  return best;
}
