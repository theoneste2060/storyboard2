import { useCallback, useEffect, useRef, useState } from "react";

import {
  appendPage,
  emptyPagesStore,
  MAIN_DASHBOARD_PAGE_ID,
  newDashboardPageId,
  PAGE_STORE_KEY,
  pagesStoreHasContent,
  parsePagesStoreWithMeta,
  serializePagesStoreWithMeta,
  shouldAdoptRemotePages,
  withPageAssignment,
  withPageFolder,
  withPageRenamed,
  withoutPage,
  withFolderRenamed,
  withoutFolder,
  type BoardPage,
  type PagesStoreLike,
} from "@/lib/dashboard";

/**
 * Board pages state for the dashboard, backed by the same localStorage store
 * the freeform board uses (pages + per-sticky assignments), so a page like
 * Kilanja filters Drive/YouTube/Messages/Contacts consistently. The store
 * also syncs to the server (/api/pages-store, last-write-wins by an embedded
 * updatedAt) so pages follow the user across devices; localStorage remains
 * the instant/offline copy.
 */

export function pageChipClass(active: boolean): string {
  return active
    ? "inline-flex items-center gap-1.5 rounded-full bg-[#d3e3fd] px-3.5 py-1.5 text-sm font-medium text-blue-950"
    : "inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50";
}

/** Raw pages-store JSON from the server (null when unavailable/empty). */
async function fetchRemotePagesRaw(): Promise<string | null> {
  try {
    const response = await fetch("/api/pages-store", { credentials: "include" });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (data && typeof data === "object" && "store" in data && typeof data.store === "string") return data.store;
    return null;
  } catch {
    return null;
  }
}

/** Fire-and-forget push; failures self-heal on next load (local stays newer). */
function pushRemotePages(raw: string) {
  void fetch("/api/pages-store", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ store: raw }),
  }).catch(() => {
    /* offline — the next load re-pushes because the local copy is newer */
  });
}

export function useBoardPages(onActivePageChange: (pageId: string | null) => void) {
  // Start from the empty store so SSR and the first client render match
  // (no hydration mismatch); the real localStorage pages load in a mount effect.
  const [pagesState, setPagesState] = useState<PagesStoreLike>(emptyPagesStore);
  const pagesRef = useRef(pagesState);
  const activePageRef = useRef<string | null>(null);
  const updatedAtRef = useRef<string | null>(null);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistLocal = useCallback((store: PagesStoreLike, updatedAt: string | null) => {
    try {
      window.localStorage.setItem(PAGE_STORE_KEY, serializePagesStoreWithMeta(store, updatedAt));
    } catch {
      // storage unavailable — pages still filter this session
    }
  }, []);

  const schedulePush = useCallback(() => {
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    pushTimerRef.current = setTimeout(() => {
      pushTimerRef.current = null;
      pushRemotePages(serializePagesStoreWithMeta(pagesRef.current, updatedAtRef.current));
    }, 600);
  }, []);

  // Load local pages instantly, then reconcile with the server copy
  // (last-write-wins by updatedAt) so pages follow across devices.
  useEffect(() => {
    let cancelled = false;
    let local = emptyPagesStore();
    let localUpdatedAt: string | null = null;
    try {
      const parsed = parsePagesStoreWithMeta(window.localStorage.getItem(PAGE_STORE_KEY));
      local = parsed.store;
      localUpdatedAt = parsed.updatedAt;
      pagesRef.current = local;
      updatedAtRef.current = localUpdatedAt;
      setPagesState(local);
    } catch {
      // storage unavailable — keep the default Main-only store
    }
    void (async () => {
      const remoteRaw = await fetchRemotePagesRaw();
      if (cancelled) return;
      const remote = remoteRaw ? parsePagesStoreWithMeta(remoteRaw) : null;
      const localHasContent = pagesStoreHasContent(local);
      if (remote && pagesStoreHasContent(remote.store) && shouldAdoptRemotePages(localUpdatedAt, remote.updatedAt)) {
        pagesRef.current = remote.store;
        updatedAtRef.current = remote.updatedAt;
        setPagesState(remote.store);
        persistLocal(remote.store, remote.updatedAt);
        return;
      }
      const localNewer =
        localHasContent &&
        (!remote || !pagesStoreHasContent(remote.store) || shouldAdoptRemotePages(remote.updatedAt, localUpdatedAt));
      if (localNewer) {
        const stamp = localUpdatedAt ?? new Date().toISOString();
        updatedAtRef.current = stamp;
        persistLocal(local, stamp);
        pushRemotePages(serializePagesStoreWithMeta(local, stamp));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [persistLocal]);

  useEffect(
    () => () => {
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    },
    [],
  );

  const persistPages = useCallback(
    (next: PagesStoreLike) => {
      const updatedAt = new Date().toISOString();
      updatedAtRef.current = updatedAt;
      pagesRef.current = next;
      setPagesState(next);
      persistLocal(next, updatedAt);
      schedulePush();
    },
    [persistLocal, schedulePush],
  );

  const selectPage = useCallback((pageId: string | null) => {
    activePageRef.current = pageId;
    onActivePageChange(pageId);
    try {
      const url = new URL(window.location.href);
      if (pageId)
        url.searchParams.set("page", pageId);
      else url.searchParams.delete("page");
      window.history.replaceState(null, "", url);
      // replaceState fires no event — tell listeners (e.g. the dock) explicitly
      window.dispatchEvent(new Event("scylla:page"));
    } catch {
      // URL sync is best-effort
    }
  }, [onActivePageChange]);

  /** Keep the ref's active page current (call from an effect in the route). */
  const syncActivePage = useCallback((pageId: string | null) => {
    activePageRef.current = pageId;
  }, []);

  /** Assign a just-created sticky to the active page (if any/specific). */
  const assignCreated = useCallback((clientKey: string) => {
    const store = pagesRef.current;
    const active = activePageRef.current;
    if (active && active !== MAIN_DASHBOARD_PAGE_ID && store.pages.some((pg) => pg.id === active))
      persistPages(withPageAssignment(store, clientKey, active));
  }, [persistPages]);

  const createFolder = useCallback((name: string, folder?: string): BoardPage => {
    const cleanFolder = folder?.trim().slice(0, 40) ?? "";
    const page: BoardPage = { id: newDashboardPageId(), name, ...(cleanFolder ? { folder: cleanFolder } : {}) };
    persistPages(appendPage(pagesRef.current, page));
    selectPage(page.id);
    return page;
  }, [persistPages, selectPage]);

  /** Move an existing page into a folder (blank = ungrouped); syncs like any store change. */
  const setPageFolder = useCallback(
    (pageId: string, folder: string) => {
      persistPages(withPageFolder(pagesRef.current, pageId, folder));
    },
    [persistPages],
  );

  /** Rename a page (sidebar edit); Main is refused by the pure helper. */
  const renamePage = useCallback(
    (pageId: string, name: string) => {
      persistPages(withPageRenamed(pagesRef.current, pageId, name));
    },
    [persistPages],
  );

  /** Delete a page (stickies move to Main); clears the active page if needed. */
  const deletePage = useCallback(
    (pageId: string) => {
      persistPages(withoutPage(pagesRef.current, pageId));
      if (activePageRef.current === pageId) selectPage(null);
    },
    [persistPages, selectPage],
  );

  /** Rename a folder across all its pages (sidebar folder edit). */
  const renameFolder = useCallback(
    (folder: string, name: string) => {
      persistPages(withFolderRenamed(pagesRef.current, folder, name));
    },
    [persistPages],
  );

  /** Delete a folder: its pages stay but become ungrouped. */
  const deleteFolder = useCallback(
    (folder: string) => {
      persistPages(withoutFolder(pagesRef.current, folder));
    },
    [persistPages],
  );

  /** Assign a sticky to a specific page (a spawned recurrence inherits its parent's page). */
  const assignToPage = useCallback(
    (clientKey: string, pageId: string) => {
      const store = pagesRef.current;
      if (store.pages.some((pg) => pg.id === pageId)) persistPages(withPageAssignment(store, clientKey, pageId));
    },
    [persistPages],
  );

  return { pagesState, selectPage, syncActivePage, assignCreated, assignToPage, createFolder, setPageFolder, renamePage, deletePage, renameFolder, deleteFolder };
}
