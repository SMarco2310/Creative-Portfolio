import { useCallback, useRef, useState } from "react";

/**
 * Runs `optimiseOne(item, reportStep)` over a list, one at a time, and tracks
 * a status per item so the admin can see exactly where each photo is, and
 * why one failed:
 *
 *   { state: "queued" }
 *   { state: "working", step: "downloading the original" | "decoding" | ... }
 *   { state: "done" }
 *   { state: "failed", error: "Timed out while uploading (waited 2 min)." }
 *
 * One photo failing never stops the rest. `stop()` lets the current photo
 * finish (so nothing is left half-saved) and skips the remaining ones.
 */
export function useOptimiseQueue(optimiseOne) {
  const [statuses, setStatuses] = useState({});
  const [running, setRunning] = useState(false);
  const stopRequested = useRef(false);

  const setStatus = useCallback((id, status) => {
    setStatuses((current) => ({ ...current, [id]: status }));
  }, []);

  const run = useCallback(
    async (items) => {
      stopRequested.current = false;
      setRunning(true);
      setStatuses((current) => {
        const next = { ...current };
        for (const item of items) next[item._id] = { state: "queued" };
        return next;
      });

      const summary = { done: [], failed: [], skipped: [] };
      for (const item of items) {
        if (stopRequested.current) {
          summary.skipped.push(item);
          setStatuses((current) => {
            const next = { ...current };
            delete next[item._id];
            return next;
          });
          continue;
        }
        const startedAt = Date.now();
        setStatus(item._id, { state: "working", step: "starting" });
        try {
          await optimiseOne(item, (step) => setStatus(item._id, { state: "working", step }));
          setStatus(item._id, { state: "done", seconds: Math.round((Date.now() - startedAt) / 1000) });
          summary.done.push(item);
        } catch (error) {
          setStatus(item._id, { state: "failed", error: error.message });
          summary.failed.push({ item, error: error.message });
        }
      }

      setRunning(false);
      return summary;
    },
    [optimiseOne, setStatus],
  );

  const stop = useCallback(() => {
    stopRequested.current = true;
  }, []);

  return { statuses, running, run, stop };
}
