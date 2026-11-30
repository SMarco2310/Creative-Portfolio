import { useEffect, useRef } from "react";

const isSupported = typeof window !== "undefined" && "IntersectionObserver" in window;

/**
 * Calls `onLoadMore` when the returned `ref` element comes within
 * `rootMargin` of the viewport, i.e. shortly BEFORE the visitor reaches it.
 *
 * `watch` must change after each load (pass the visible count). That rebuilds
 * the observer, whose first report says whether the marker is STILL in range,
 * e.g. on a tall screen where one batch doesn't fill the page. An observer
 * only fires on changes, so without this the gallery would stall.
 */
export function useInfiniteScroll({ onLoadMore, enabled, watch, rootMargin = "600px 0px" }) {
  const ref = useRef(null);
  const onLoadMoreRef = useRef(onLoadMore);

  useEffect(() => {
    onLoadMoreRef.current = onLoadMore;
  });

  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node || !isSupported) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          // Stop immediately so one approach can't trigger two loads.
          observer.disconnect();
          onLoadMoreRef.current();
        }
      },
      { rootMargin },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled, rootMargin, watch]);

  return { ref, isSupported };
}
