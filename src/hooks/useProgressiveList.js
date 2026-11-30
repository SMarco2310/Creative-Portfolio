import { useCallback, useState } from "react";

/**
 * Reveals a list in pages: `visible` grows by `pageSize` each time `showMore`
 * is called. Changing `resetKey` (e.g. the selected category) starts over.
 *
 * It only limits RENDERING. The full list is already in memory, which is fine
 * for ~50 images; at a few hundred, swap the source for a paginated query.
 */
export function useProgressiveList(items, { pageSize = 6, resetKey } = {}) {
  const [count, setCount] = useState(pageSize);
  const [lastResetKey, setLastResetKey] = useState(resetKey);

  // Reset during render (not in an effect) so the old count never flashes.
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey);
    setCount(pageSize);
  }

  const showMore = useCallback(() => setCount((current) => current + pageSize), [pageSize]);

  return {
    visible: items.slice(0, count),
    hasMore: count < items.length,
    showMore,
  };
}
