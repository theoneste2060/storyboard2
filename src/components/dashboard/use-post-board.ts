import { useCallback, type Dispatch, type SetStateAction } from "react";

import { isNoteArray, recordField, type BoardNoteLike } from "@/lib/dashboard";
import { applyQueuedStoryboardBody, enqueueOutbox, isOfflineNow, markSyncedNow, saveDashboardCache } from "@/lib/offline-sync";

/**
 * Dashboard board writes: straight to the server when online; when offline
 * the write is queued in the outbox and echoed into local state at once
 * (the server copy catches up on the next online moment — daily backup).
 */
export function usePostBoard(
  setNotes: Dispatch<SetStateAction<BoardNoteLike[]>>,
  setNotice: Dispatch<SetStateAction<string | null>>,
) {
  return useCallback(
    async (body: { notes: unknown[]; deleted: string[] }): Promise<boolean> => {
      try {
        const response = await fetch("/api/storyboard", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) return false;
        const saved = recordField(payload, "notes");
        if (isNoteArray(saved)) {
          setNotes(saved);
          saveDashboardCache(saved);
        }
        markSyncedNow();
        const conflicts = recordField(payload, "conflicts");
        if (Array.isArray(conflicts) && conflicts.length > 0) {
          setNotice("Kept the newer saved version of a sticky edited elsewhere — your board now shows the latest.");
        }
        return true;
      } catch {
        if (!isOfflineNow()) return false;
        if (!enqueueOutbox("/api/storyboard", body)) return false;
        setNotes((prev) => {
          const merged = applyQueuedStoryboardBody(prev, body);
          return isNoteArray(merged) ? merged : prev;
        });
        setNotice("Saved on this device — syncs to the server when you're back online.");
        return true;
      }
    },
    [setNotes, setNotice],
  );
}
