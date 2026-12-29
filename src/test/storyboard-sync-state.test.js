import { describe, expect, it } from "vitest";
import {
    createPendingPersistence,
    createPendingSnapshot,
    isPendingForUser,
    mergePendingNotes,
    parsePending,
    pendingClearedBySync,
    serializePending,
} from "../../public/storyboard-sync-state.js";

const serverNotes = [
    { client_key: "a", text: "server a" },
    { client_key: "b", text: "server b" },
    { client_key: "c", text: "server c" },
];

function snapshot(overrides = {}) {
    return createPendingSnapshot({
        userId: "owner-1",
        notes: [],
        deleted: [],
        revision: 3,
        savedAt: "2026-12-29T10:00:00.000Z",
        ...overrides,
    });
}

describe("pending snapshot (de)serialization", () => {
    it("round-trips through JSON", () => {
        const snap = snapshot({ notes: serverNotes, deleted: ["x"] });
        expect(parsePending(serializePending(snap))).toEqual(snap);
    });

    it("rejects malformed snapshots instead of restoring garbage", () => {
        expect(parsePending(null)).toBeNull();
        expect(parsePending("")).toBeNull();
        expect(parsePending("not json")).toBeNull();
        expect(parsePending(JSON.stringify({ v: 2, notes: [], deleted: [] }))).toBeNull();
        expect(parsePending(JSON.stringify({ v: 1, notes: [{ no_key: 1 }], deleted: [] }))).toBeNull();
        expect(parsePending(JSON.stringify([1, 2]))).toBeNull();
    });

    it("scopes pending state to its account, with empty id as wildcard", () => {
        expect(isPendingForUser(snapshot(), "owner-1")).toBe(true);
        expect(isPendingForUser(snapshot(), "someone-else")).toBe(false);
        expect(isPendingForUser(snapshot({ userId: "" }), "owner-1")).toBe(true);
        expect(isPendingForUser(snapshot(), "")).toBe(true);
        expect(isPendingForUser(null, "owner-1")).toBe(false);
    });
});

describe("mergePendingNotes", () => {
    it("returns the server board untouched when there is no pending state", () => {
        const merged = mergePendingNotes(serverNotes, null);
        expect(merged).toEqual({ notes: serverNotes, deleted: [] });
        expect(merged.notes).not.toBe(serverNotes);
    });

    it("pending edits win per note, new local notes append, deletions apply", () => {
        const pending = snapshot({
            notes: [
                { client_key: "b", text: "local b (newer)" },
                { client_key: "d", text: "created offline" },
            ],
            deleted: ["c"],
        });
        const merged = mergePendingNotes(serverNotes, pending);
        expect(merged.notes.map((n) => n.client_key + ":" + n.text)).toEqual([
            "a:server a",
            "b:local b (newer)",
            "d:created offline",
        ]);
        expect(merged.deleted).toEqual(["c"]);
    });

    it("a note both edited and deleted locally stays deleted", () => {
        const pending = snapshot({
            notes: [{ client_key: "a", text: "edited then deleted" }],
            deleted: ["a"],
        });
        const merged = mergePendingNotes(serverNotes, pending);
        expect(merged.notes.map((n) => n.client_key)).toEqual(["b", "c"]);
    });
});

describe("pendingClearedBySync", () => {
    it("clears only snapshots at or behind the synced revision", () => {
        expect(pendingClearedBySync(2, 3)).toBe(true);
        expect(pendingClearedBySync(3, 3)).toBe(true);
        expect(pendingClearedBySync(4, 3)).toBe(false);
    });
});

function makeStore(userId = "owner-1") {
    const backing = new Map();
    const state = {
        userId,
        snapshot: { notes: [{ client_key: "n1", text: "hi" }], deleted: [], revision: 5, savedAt: "2026-12-29T10:00:00.000Z" },
        errors: 0,
    };
    const store = createPendingPersistence({
        getStorage: () => ({
            getItem: (k) => (backing.has(k) ? backing.get(k) : null),
            setItem: (k, v) => backing.set(k, v),
            removeItem: (k) => backing.delete(k),
        }),
        getUserId: () => state.userId,
        getSnapshot: () => state.snapshot,
        onError: () => { state.errors += 1; },
    });
    return { store, backing, state };
}

describe("createPendingPersistence", () => {
    it("does not write before loaded or while clean", () => {
        const { store, backing } = makeStore();
        store.markDirty();
        store.save();
        expect(backing.size).toBe(0);
        store.setLoaded(true);
        store.setDirty(false);
        store.save();
        expect(backing.size).toBe(0);
    });

    it("saves a scoped snapshot once loaded and dirty, and reads it back", () => {
        const { store, backing } = makeStore();
        store.setLoaded(true);
        store.markDirty();
        store.save();
        expect(backing.size).toBe(1);
        const pending = store.read();
        expect(pending?.userId).toBe("owner-1");
        expect(pending?.notes).toEqual([{ client_key: "n1", text: "hi" }]);
        expect(pending?.revision).toBe(5);
    });

    it("hides another account's pending state and clears on sync", () => {
        const { store, backing, state } = makeStore();
        store.setLoaded(true);
        store.markDirty();
        store.save();
        state.userId = "someone-else";
        expect(store.read()).toBeNull();
        state.userId = "owner-1";
        store.clear();
        expect(backing.size).toBe(0);
        expect(store.dirty).toBe(false);
        store.save(); // clean again: must not resurrect the cleared snapshot
        expect(backing.size).toBe(0);
    });

    it("reports storage failures through onError instead of throwing", () => {
        const store = createPendingPersistence({
            getStorage: () => { throw new Error("denied"); },
            getUserId: () => "owner-1",
            getSnapshot: () => ({ notes: [], deleted: [], revision: 1, savedAt: "" }),
            onError: () => { state.errors += 1; },
        });
        const state = { errors: 0 };
        store.setLoaded(true);
        store.markDirty();
        expect(() => store.save()).not.toThrow();
        expect(state.errors).toBe(1);
        expect(store.read()).toBeNull();
    });
});
