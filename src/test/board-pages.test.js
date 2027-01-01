import { describe, expect, it } from "vitest";

import {
  createPagesStore,
  MAIN_PAGE_ID,
  parseBackupJson,
  sanitizePageName,
  sanitizePagesState,
} from "../../public/storyboard-text-tools.js";
import { parseBackupBundle } from "../../public/storyboard-pages.js";

function memStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
  };
}

describe("board pages store", () => {
  it("defaults to a single Main page", () => {
    const state = sanitizePagesState(null);
    expect(state.pages).toEqual([{ id: "main", name: "Main" }]);
    expect(state.assignments).toEqual({});
    expect(createPagesStore(memStorage()).getState().pages).toHaveLength(1);
    expect(createPagesStore(memStorage()).getActiveId()).toBe("");
  });

  it("creates unique pages, trims names, and rejects blanks", () => {
    const store = createPagesStore(memStorage());
    const forex = store.create("  Forex  ");
    expect(forex.name).toBe("Forex");
    expect(forex.id).not.toBe(MAIN_PAGE_ID);
    const kilanja = store.create("Kilanja");
    expect(kilanja.id).not.toBe(forex.id);
    const dupe = store.create("Forex");
    expect(dupe.id).not.toBe(forex.id);
    expect(dupe.id).not.toBe(kilanja.id);
    expect(store.create("   ")).toBeNull();
    expect(sanitizePageName("  Bible Study ")).toBe("Bible Study");
    expect(store.getState().pages.map((p) => p.name)).toEqual(["Main", "Forex", "Kilanja", "Forex"]);
  });

  it("assigns new notes to the active page, defaulting to Main", () => {
    const store = createPagesStore(memStorage());
    store.assignNew("n1");
    expect(store.notePageId("n1")).toBe(MAIN_PAGE_ID);
    const geo = store.create("Geotesta");
    store.setActiveId(geo.id);
    store.assignNew("n2");
    expect(store.notePageId("n2")).toBe(geo.id);
    store.assign("n2", MAIN_PAGE_ID);
    expect(store.notePageId("n2")).toBe(MAIN_PAGE_ID);
    store.assign("n2", "missing-page");
    expect(store.notePageId("n2")).toBe(MAIN_PAGE_ID);
  });

  it("counts notes per page and moves orphan stickies to Main on delete", () => {
    const store = createPagesStore(memStorage());
    const bible = store.create("Bible Study");
    store.assign("a", bible.id);
    store.assign("b", bible.id);
    store.assign("c", MAIN_PAGE_ID);
    const counts = Object.fromEntries(
      store.pagesWithCounts([{ client_key: "a" }, { client_key: "b" }, { client_key: "c" }, { client_key: "d" }]).map((p) => [p.name, p.count]),
    );
    expect(counts).toEqual({ Main: 2, "Bible Study": 2 });
    expect(store.remove(bible.id)).toBe(true);
    expect(store.notePageId("a")).toBe(MAIN_PAGE_ID);
    expect(store.notePageId("b")).toBe(MAIN_PAGE_ID);
    expect(store.getState().pages).toEqual([{ id: "main", name: "Main" }]);
  });

  it("renames pages (not Main), refuses deleting Main, and validates active id", () => {
    const store = createPagesStore(memStorage());
    const page = store.create("Forex");
    expect(store.rename(page.id, "Forex Pro")).toBe(true);
    expect(store.rename(page.id, "  ")).toBe(false);
    expect(store.rename(MAIN_PAGE_ID, "Home")).toBe(false);
    expect(store.remove(MAIN_PAGE_ID)).toBe(false);
    expect(store.setActiveId(page.id)).toBe(page.id);
    expect(store.hasPage(page.id)).toBe(true);
    expect(store.setActiveId("nope")).toBe("");
    expect(store.getActiveId()).toBe("");
    expect(store.setActiveId(MAIN_PAGE_ID)).toBe(MAIN_PAGE_ID);
    store.setActiveId(page.id);
    store.remove(page.id);
    expect(store.getActiveId()).toBe(MAIN_PAGE_ID);
    expect(store.setActiveId("")).toBe("");
    expect(store.getActiveId()).toBe("");
  });

  it("persists to storage and round-trips through the store", () => {
    const storage = memStorage();
    const store = createPagesStore(storage);
    const page = store.create("Geotesta");
    store.assign("sticky-1", page.id);
    const restored = createPagesStore(storage);
    expect(restored.getState()).toEqual(store.getState());
    expect(restored.notePageId("sticky-1")).toBe(page.id);
  });

  it("sanitizes malformed persisted state", () => {
    const withFolder = sanitizePagesState({
        pages: [
            { id: "main", name: "Main", folder: "Nope" },
            { id: "p9", name: "Kilanja", folder: " Trips " },
        ],
        assignments: {},
    });
    expect(withFolder.pages.find((pg) => pg.id === "p9")?.folder).toBe("Trips");
    expect(withFolder.pages[0].folder).toBeUndefined();

    const clean = sanitizePagesState({
      pages: [
        { id: "main", name: "Renamed" },
        { id: "p1", name: "  " },
        { id: "main", name: "Dupe" },
        "junk",
        { id: "p2", name: "Keep" },
      ],
      assignments: { a: "p2", b: "gone", "": "p2" },
      activeId: "gone",
    });
    expect(clean.pages).toEqual([
      { id: "main", name: "Main" },
      { id: "p2", name: "Keep" },
    ]);
    expect(clean.assignments).toEqual({ a: "p2" });
    expect(sanitizePagesState(null).pages).toEqual([{ id: "main", name: "Main" }]);
    expect(sanitizePagesState(undefined).assignments).toEqual({});
  });

  it("parseBackupBundle returns notes plus a sanitized pages store filtered to imported keys", () => {
    const text = JSON.stringify({
      notes: [
        { client_key: "a", text: "hi" },
        { client_key: "b", text: "yo" },
      ],
      pagesStore: {
        pages: [
          { id: "main", name: "Main" },
          { id: "p1", name: "Work", folder: "Business" },
        ],
        assignments: { a: "p1", b: "main", ghost: "p1", c: "nope" },
      },
    });
    const bundle = parseBackupBundle(text);
    expect(bundle.notes).toHaveLength(2);
    expect(bundle.pagesStore.pages.map((pg) => pg.id)).toEqual(["main", "p1"]);
    expect(bundle.pagesStore.assignments).toEqual({ a: "p1" });
    expect(parseBackupJson(text)).toHaveLength(2);
  });

  it("parseBackupBundle returns a null pages store for notes-only backups", () => {
    const bundle = parseBackupBundle(JSON.stringify([{ client_key: "a", text: "x" }]));
    expect(bundle.notes).toHaveLength(1);
    expect(bundle.pagesStore).toBeNull();
  });

  it("pages store replace() swaps in imported pages and assignments", () => {
    const store = createPagesStore(memStorage());
    store.replace({ pages: [{ id: "p1", name: "Work" }], assignments: { a: "p1" } });
    expect(store.getState().pages.map((pg) => pg.id)).toEqual(["main", "p1"]);
    expect(store.notePageId("a")).toBe("p1");
    expect(store.notePageId("zzz")).toBe(MAIN_PAGE_ID);
  });
});
