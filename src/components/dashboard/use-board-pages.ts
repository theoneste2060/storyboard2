import { useCallback, useEffect, useRef, useState } from "react";

import {
  appendPage,
  emptyPagesStore,
  MAIN_DASHBOARD_PAGE_ID,
  newDashboardPageId,
  PAGE_STORE_KEY,
  parsePagesStore,
  serializePagesStore,
  withPageAssignment,
  type BoardPage,
  type PagesStoreLike,
} from "@/lib/dashboard";

/**
 * Board pages state for the dashboard, backed by the same localStorage store
 * the freeform board uses (pages + per-sticky assignments), so a page like
 * Kilanja filters Drive/YouTube/Messages/Contacts consistently.
 */

export function pageChipClass(active: boolean): string {
  return active
    ? "inline-flex items-center gap-1.5 rounded-full bg-[#d3e3fd] px-3.5 py-1.5 text-sm font-medium text-blue-950"
    : "inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50";
}

export function useBoardPages(onActivePageChange: (pageId: string | null) => void) {
  // Start from the empty store so SSR and the first client render match
  // (no hydration mismatch); the real localStorage pages load in a mount effect.
  const [pagesState, setPagesState] = useState<PagesStoreLike>(emptyPagesStore);
  const pagesRef = useRef(pagesState);
  const activePageRef = useRef<string | null>(null);
  useEffect(() => {
    try {
      const stored = parsePagesStore(window.localStorage.getItem(PAGE_STORE_KEY));
      pagesRef.current = stored;
      setPagesState(stored);
    } catch {
      // storage unavailable — keep the default Main-only store
    }
  }, []);

  const persistPages = useCallback((next: PagesStoreLike) => {
    pagesRef.current = next;
    setPagesState(next);
    try {
      window.localStorage.setItem(PAGE_STORE_KEY, serializePagesStore(next));
    } catch {
      // storage unavailable — pages still filter this session
    }
  }, []);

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

  const createFolder = useCallback((name: string): BoardPage => {
    const page = { id: newDashboardPageId(), name };
    persistPages(appendPage(pagesRef.current, page));
    selectPage(page.id);
    return page;
  }, [persistPages, selectPage]);

  return { pagesState, selectPage, syncActivePage, assignCreated, createFolder };
}
