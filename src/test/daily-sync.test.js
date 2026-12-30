import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
    DAY_MS,
    isDailySyncDue,
    readLastSyncAt,
    saveLastSyncAt,
    shouldSyncOnTrigger,
} from "../../public/storyboard-sync-state.js";

const NOW = 1_700_000_000_000;

function fakeStorage(initial = {}) {
    const map = new Map(Object.entries(initial));
    return {
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => void map.set(k, v),
        removeItem: (k) => void map.delete(k),
        map,
    };
}

describe("board daily sync cadence (mirrors src/lib/offline-sync.ts)", () => {
    it("due after a full day or when never synced", () => {
        expect(isDailySyncDue(null, NOW)).toBe(true);
        expect(isDailySyncDue(NOW - DAY_MS, NOW)).toBe(true);
        expect(isDailySyncDue(NOW - DAY_MS + 1, NOW)).toBe(false);
        expect(DAY_MS).toBe(24 * 60 * 60 * 1000);
    });

    it("triggers: load/reconnect/pagehide use pending, timer uses due, manual always (online only)", () => {
        const base = { lastSyncMs: NOW, nowMs: NOW, online: true };
        expect(shouldSyncOnTrigger("load", { ...base, pendingCount: 1 })).toBe(true);
        expect(shouldSyncOnTrigger("load", { ...base, pendingCount: 0, lastSyncMs: NOW - DAY_MS })).toBe(true);
        expect(shouldSyncOnTrigger("load", { ...base, pendingCount: 0 })).toBe(false);
        expect(shouldSyncOnTrigger("reconnect", { ...base, pendingCount: 1 })).toBe(true);
        expect(shouldSyncOnTrigger("reconnect", { ...base, pendingCount: 0 })).toBe(false);
        expect(shouldSyncOnTrigger("pagehide", { ...base, pendingCount: 1 })).toBe(true);
        expect(shouldSyncOnTrigger("timer", { ...base, pendingCount: 0 })).toBe(false);
        expect(shouldSyncOnTrigger("timer", { ...base, pendingCount: 0, lastSyncMs: null })).toBe(true);
        expect(shouldSyncOnTrigger("manual", { ...base, pendingCount: 0, online: false })).toBe(false);
    });

    it("persists last-sync in the shared storage key", () => {
        const storage = fakeStorage();
        expect(readLastSyncAt(storage)).toBeNull();
        saveLastSyncAt(storage, NOW);
        expect(readLastSyncAt(storage)).toBe(NOW);
        expect(storage.map.get("sticky_storyboard_last_sync_v1")).toBe(String(NOW));
        expect(readLastSyncAt(null)).toBeNull();
        expect(readLastSyncAt(fakeStorage({ sticky_storyboard_last_sync_v1: "x" }))).toBeNull();
    });

    it("board scheduleSync no longer pushes on a 900ms timer (daily cadence)", () => {
        const src = readFileSync(join(process.cwd(), "public/storyboard.js"), "utf8");
        expect(src).not.toContain("syncTimer = setTimeout");
        expect(src).toContain('catchUpSync("timer")');
        expect(src).toContain('shouldSyncOnTrigger("load"');
        expect(src).toContain("saveLastSyncAt(localStorage, Date.now())");
    });
});
