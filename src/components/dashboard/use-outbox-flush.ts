import { useEffect, useRef } from "react";

import { flushOutbox } from "@/lib/offline-sync";

/** Replay offline-queued writes on mount and whenever connectivity returns. */
export function useOutboxFlush(onFlushed: () => void): void {
  const callbackRef = useRef(onFlushed);
  useEffect(() => {
    callbackRef.current = onFlushed;
  });
  useEffect(() => {
    let cancelled = false;
    const flush = () => {
      void flushOutbox().then((flushed) => {
        if (!cancelled && flushed > 0) callbackRef.current();
      });
    };
    flush();
    window.addEventListener("online", flush);
    return () => {
      cancelled = true;
      window.removeEventListener("online", flush);
    };
  }, []);
}
