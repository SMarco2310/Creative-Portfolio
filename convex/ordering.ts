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

export type Ordered<I> = { _id: I; sortOrder: number };

/**
 * Place `id` between two neighbours in an ordered list. One write normally;
 * renumbers the list when the neighbours are too close (see top of file).
 * `setOrder` performs the write, so this works for any table, type-checked.
 */
export async function placeBetween<I>(
  list: Ordered<I>[],
  id: I,
  before: Ordered<I> | null,
  after: Ordered<I> | null,
  setOrder: (id: I, sortOrder: number) => Promise<void>,
) {
  const position = positionBetween(before?.sortOrder ?? null, after?.sortOrder ?? null);
  if (position !== null) {
    await setOrder(id, position);
    return;
  }
  const others = list.filter((item) => item._id !== id);
  const target = list.find((item) => item._id === id);
  if (!target) throw new Error("Item not found in list");
  const insertAt = before ? others.findIndex((item) => item._id === before._id) + 1 : 0;
  others.splice(insertAt, 0, target);
  const positions = evenlySpaced(others.length);
  for (const [index, item] of others.entries()) {
    await setOrder(item._id, positions[index]);
  }
}
