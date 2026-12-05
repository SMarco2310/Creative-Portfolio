/**
 * Ordering by "fractional position": an item moved between two neighbours
 * gets a sortOrder halfway between theirs, so a move is ONE write instead of
 * renumbering the whole list.
 *
 * Repeatedly inserting at the same spot halves the gap each time; after ~50
 * halvings floating point runs out of room. `positionBetween` returns null
 * then, and the caller renumbers that one list (rare, O(n)).
 */

const GAP = 1;
const MIN_GAP = 1e-9;

export function positionBetween(before: number | null, after: number | null): number | null {
  if (before === null && after === null) return 0;
  if (before === null) return (after as number) - GAP;
  if (after === null) return before + GAP;
  if (after - before < MIN_GAP) return null;
  return before + (after - before) / 2;
}

/** Even spacing for a list being renumbered: 0, 1, 2, ... */
export function evenlySpaced(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index * GAP);
}
