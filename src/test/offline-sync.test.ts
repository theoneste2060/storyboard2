import { describe, expect, it } from "vitest";

import {
  appendOutbox,
  applyOutboxToNotes,
  DAY_MS,
  enqueueOutbox,
  flushOutbox,
  isDailySyncDue,
  markSyncedNow,
  nextDailySyncAt,
  parseOutbox,
  readDashboardCache,
  readLastSyncAt,
  saveDashboardCache,
  shouldSyncOnTrigger,
  type OutboxEntry,
} from "../lib/offline-sync";

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
}

const NOW = 1_700_000_000_000;

describe("daily sync cadence", () => {
  it("is due when never synced or after a full day, not before", () => {
    expect(isDailySyncDue(null, NOW)).toBe(true);
    expect(isDailySyncDue(NOW - DAY_MS, NOW)).toBe(true);
    expect(isDailySyncDue(NOW - DAY_MS + 1, NOW)).toBe(false);
    expect(isDailySyncDue(NOW, NOW)).toBe(false);
  });

  it("computes the next due time", () => {
    expect(nextDailySyncAt(null)).toBeNull();
    expect(nextDailySyncAt(NOW)).toBe(NOW + DAY_MS);
  });

  it("syncs on the right triggers: pending on load/reconnect/pagehide, due on timer/load, manual always when online", () => {
    const base = { lastSyncMs: NOW, nowMs: NOW, online: true };
    expect(shouldSyncOnTrigger("load", { ...base, pendingCount: 1 })).toBe(true);
    expect(shouldSyncOnTrigger("load", { ...base, pendingCount: 0 })).toBe(false);
    expect(shouldSyncOnTrigger("load", { ...base, pendingCount: 0, lastSyncMs: NOW - DAY_MS })).toBe(true);
    expect(shouldSyncOnTrigger("reconnect", { ...base, pendingCount: 2 })).toBe(true);
    expect(shouldSyncOnTrigger("reconnect", { ...base, pendingCount: 0, lastSyncMs: null })).toBe(false);
    expect(shouldSyncOnTrigger("pagehide", { ...base, pendingCount: 1 })).toBe(true);
    expect(shouldSyncOnTrigger("timer", { ...base, pendingCount: 0 })).toBe(false);
    expect(shouldSyncOnTrigger("timer", { ...base, pendingCount: 0, lastSyncMs: NOW - DAY_MS - 5 })).toBe(true);
    expect(shouldSyncOnTrigger("manual", { ...base, pendingCount: 0 })).toBe(true);
    expect(shouldSyncOnTrigger("manual", { ...base, pendingCount: 3, online: false })).toBe(false);
    expect(shouldSyncOnTrigger("load", { ...base, pendingCount: 3, online: false })).toBe(false);
  });

  it("persists the last-sync timestamp (shared board key)", () => {
    const storage = fakeStorage();
    expect(readLastSyncAt(storage)).toBeNull();
    expect(markSyncedNow(NOW, storage)).toBe(true);
    expect(readLastSyncAt(storage)).toBe(NOW);
    expect(storage.map.get("sticky_storyboard_last_sync_v1")).toBe(String(NOW));
    expect(readLastSyncAt(fakeStorage({ sticky_storyboard_last_sync_v1: "garbage" }))).toBeNull();
  });
});

describe("dashboard outbox", () => {
  it("parses defensively and caps the queue", () => {
    expect(parseOutbox(null)).toEqual([]);
    expect(parseOutbox("not json")).toEqual([]);
    expect(parseOutbox('[{"path":"/x"}]')).toEqual([]);
    const entries: OutboxEntry[] = Array.from({ length: 205 }, (_, i) => ({ path: "/p", body: { i }, queuedAt: "" }));
    const capped = appendOutbox(entries, { path: "/last", body: {}, queuedAt: "" });
    expect(capped.length).toBe(200);
    expect(capped[capped.length - 1]?.path).toBe("/last");
  });

  it("queues and flushes in order, stopping at the first failure", async () => {
    const storage = fakeStorage();
    expect(enqueueOutbox("/api/storyboard", { notes: [], deleted: [] }, storage)).toBe(true);
    expect(enqueueOutbox("/api/note-tags", { client_key: "k1", tag: "t" }, storage)).toBe(true);
    const calls: string[] = [];
    const flushed = await flushOutbox(storage, async (input: RequestInfo | URL) => {
      const path = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(path);
      return new Response(null, { status: path === "/api/note-tags" ? 500 : 200 });
    });
    expect(calls).toEqual(["/api/storyboard", "/api/note-tags"]);
    expect(flushed).toBe(1);
    expect(readLastSyncAt(storage)).not.toBeNull();
    // the failed entry remains queued with its body intact
    const restored = await flushOutbox(storage, async () => new Response(null, { status: 200 }));
    expect(restored).toBe(1);
    expect(await flushOutbox(storage, async () => new Response(null, { status: 200 }))).toBe(0);
  });

  it("applies queued storyboard writes over a cached note list", () => {
    type N = { client_key: string; text: string };
    const cached: N[] = [
      { client_key: "a", text: "old" },
      { client_key: "b", text: "bye" },
    ];
    const entries: OutboxEntry[] = [
      {
        path: "/api/storyboard",
        body: { notes: [{ client_key: "a", text: "new" }, { client_key: "c", text: "added" }], deleted: ["b"] },
        queuedAt: "",
      },
      { path: "/api/note-tags", body: { client_key: "a", tag: "x" }, queuedAt: "" },
    ];
    expect(applyOutboxToNotes(cached, entries)).toEqual([
      { client_key: "a", text: "new" },
      { client_key: "c", text: "added" },
    ]);
  });

  it("round-trips the dashboard offline cache", () => {
    const storage = fakeStorage();
    expect(readDashboardCache(storage)).toBeNull();
    saveDashboardCache([{ client_key: "k1" }], storage);
    expect(readDashboardCache(storage)).toEqual([{ client_key: "k1" }]);
  });
});
