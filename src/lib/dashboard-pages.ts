/**
 * Board pages store (shared with the freeform board): pages, folders and
 * per-sticky assignments, parsed/serialized for localStorage + the server
 * sync blob. Split out of dashboard.ts (600-line lint cap); dashboard.ts
 * re-exports everything here for existing callers.
 *
 * The board keeps the same store in localStorage under PAGE_STORE_KEY (see
 * public/storyboard-text-tools.js createPagesStore). A sticky belongs to a
 * page when assigned to it, or via a #hashtag matching the page name.
 */

/* ---------------- Board pages (shared with the freeform board) ----------------
 * The board keeps pages + per-sticky assignments in localStorage under the
 * same key (see public/storyboard-text-tools.js createPagesStore). The
 * dashboard reads that same store so a page like Kilanja filters Drive,
 * YouTube, Messages and Contacts alike — a sticky belongs to a page when it
 * is assigned to it, or carries a #hashtag matching the page name. */

export const PAGE_STORE_KEY = "sticky_storyboard_pages_v1";
export const MAIN_DASHBOARD_PAGE_ID = "main";

/** A board page; `folder` optionally groups pages into sidebar folders. */
export type BoardPage = { id: string; name: string; folder?: string };
export type PagesStoreLike = { pages: BoardPage[]; assignments: Record<string, string> };

export function emptyPagesStore(): PagesStoreLike {
  return { pages: [{ id: MAIN_DASHBOARD_PAGE_ID, name: "Main" }], assignments: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parsePagesStore(raw: string | null | undefined): PagesStoreLike {
  if (!raw) return emptyPagesStore();
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return emptyPagesStore();
  }
  if (!isRecord(value)) return emptyPagesStore();
  const pages: BoardPage[] = [{ id: MAIN_DASHBOARD_PAGE_ID, name: "Main" }];
  const seen = new Set<string>([MAIN_DASHBOARD_PAGE_ID]);
  if (Array.isArray(value["pages"])) {
    value["pages"].forEach((pg) => {
      if (!isRecord(pg))
        return;
      const { id, name, folder } = pg;
      if (typeof id !== "string" || !id || seen.has(id) || typeof name !== "string" || !name.trim())
        return;
      seen.add(id);
      const cleanFolder = typeof folder === "string" ? folder.trim().slice(0, 40) : "";
      pages.push({ id, name: name.trim(), ...(cleanFolder ? { folder: cleanFolder } : {}) });
    });
  }
  const assignments: Record<string, string> = {};
  if (isRecord(value["assignments"])) {
    Object.entries(value["assignments"]).forEach(([key, pageId]) => {
      if (key && typeof pageId === "string" && pageId !== MAIN_DASHBOARD_PAGE_ID && seen.has(pageId))
        assignments[key] = pageId;
    });
  }
  return { pages, assignments };
}

export function serializePagesStore(store: PagesStoreLike): string {
  return JSON.stringify({ pages: store.pages, assignments: store.assignments });
}

/** client_key of the server-side pages-store row (synced via /api/pages-store). */
export const PAGES_STORE_CLIENT_KEY = "__scylla_pages_store__";

export type PagesStoreSnapshot = { store: PagesStoreLike; updatedAt: string | null };

/** Serialize with the sync timestamp embedded (legacy parsers ignore it). */
export function serializePagesStoreWithMeta(store: PagesStoreLike, updatedAt: string | null): string {
  return JSON.stringify({ pages: store.pages, assignments: store.assignments, updatedAt });
}

export function parsePagesStoreWithMeta(raw: string | null | undefined): PagesStoreSnapshot {
  const store = parsePagesStore(raw);
  let updatedAt: string | null = null;
  try {
    const value: unknown = JSON.parse(raw ?? "");
    if (value && typeof value === "object" && "updatedAt" in value && typeof value.updatedAt === "string") updatedAt = value.updatedAt;
  } catch {
    /* legacy or malformed — no timestamp */
  }
  return { store, updatedAt };
}

/** True when a store carries user content beyond the default Main page. */
export function pagesStoreHasContent(store: PagesStoreLike): boolean { return store.pages.length > 1 || Object.keys(store.assignments).length > 0; }

/** Last-write-wins by ISO timestamp: adopt the remote copy only when newer. */
export function shouldAdoptRemotePages(localUpdatedAt: string | null, remoteUpdatedAt: string | null): boolean { if (!remoteUpdatedAt) return false; return !localUpdatedAt || remoteUpdatedAt > localUpdatedAt; }

export function appendPage(store: PagesStoreLike, page: BoardPage): PagesStoreLike {
  if (store.pages.some((pg) => pg.id === page.id)) return store;
  return { ...store, pages: [...store.pages, page] };
}

/** Group pages for the sidebar: ungrouped (Main first) then each folder A–Z. */
export function groupPagesByFolder(pages: BoardPage[]): { folder: string | null; pages: BoardPage[] }[] {
  const groups = new Map<string | null, BoardPage[]>();
  for (const page of pages) {
    const key = page.id === MAIN_DASHBOARD_PAGE_ID ? null : page.folder?.trim() || null;
    groups.set(key, [...(groups.get(key) ?? []), page]);
  }
  const folderNames = [...groups.keys()].filter((k): k is string => k !== null).toSorted((a, b) => a.localeCompare(b));
  const ordered: { folder: string | null; pages: BoardPage[] }[] = [];
  const ungrouped = groups.get(null);
  if (ungrouped?.length) ordered.push({ folder: null, pages: ungrouped });
  for (const folder of folderNames) ordered.push({ folder, pages: groups.get(folder) ?? [] });
  return ordered;
}

/** Move a page into a folder (blank folder = ungrouped). Main stays put. */
export function withPageFolder(store: PagesStoreLike, pageId: string, folder: string): PagesStoreLike {
  if (pageId === MAIN_DASHBOARD_PAGE_ID || !store.pages.some((pg) => pg.id === pageId)) return store;
  const clean = folder.trim().slice(0, 40);
  return {
    ...store,
    pages: store.pages.map((pg) => (pg.id !== pageId ? pg : clean ? { ...pg, folder: clean } : { id: pg.id, name: pg.name })),
  };
}

/** Rename a page (Main keeps its name). Blank names are refused. */
export function withPageRenamed(store: PagesStoreLike, pageId: string, name: string): PagesStoreLike {
  const clean = name.trim().slice(0, 60);
  if (!clean || pageId === MAIN_DASHBOARD_PAGE_ID || !store.pages.some((pg) => pg.id === pageId)) return store;
  return { ...store, pages: store.pages.map((pg) => (pg.id !== pageId ? pg : { ...pg, name: clean })) };
}

/** Delete a page: its stickies fall back to Main (assignments dropped). Main cannot be deleted. */
export function withoutPage(store: PagesStoreLike, pageId: string): PagesStoreLike {
  if (pageId === MAIN_DASHBOARD_PAGE_ID || !store.pages.some((pg) => pg.id === pageId)) return store;
  const assignments: Record<string, string> = {};
  Object.entries(store.assignments).forEach(([key, pg]) => { if (pg !== pageId) assignments[key] = pg; });
  return { pages: store.pages.filter((pg) => pg.id !== pageId), assignments };
}

/** Rename a folder across every page in it (blank = ungroup those pages). */
export function withFolderRenamed(store: PagesStoreLike, folder: string, name: string): PagesStoreLike {
  const clean = name.trim().slice(0, 40);
  return {
    ...store,
    pages: store.pages.map((pg) => {
      if (pg.id === MAIN_DASHBOARD_PAGE_ID || pg.folder?.trim() !== folder) return pg;
      return clean ? { ...pg, folder: clean } : { id: pg.id, name: pg.name };
    }),
  };
}

/** Delete a folder: pages stay, just ungrouped (back to the top level). */
export function withoutFolder(store: PagesStoreLike, folder: string): PagesStoreLike {
  return withFolderRenamed(store, folder, "");
}

export function withPageAssignment(store: PagesStoreLike, noteKey: string, pageId: string): PagesStoreLike {
  const assignments = { ...store.assignments };
  if (pageId !== MAIN_DASHBOARD_PAGE_ID && store.pages.some((pg) => pg.id === pageId))
    assignments[noteKey] = pageId;
  else delete assignments[noteKey];
  return { ...store, assignments };
}

export function newDashboardPageId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

