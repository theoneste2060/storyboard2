import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { normalizeNote, serializeNote, type NoteRow } from "../lib/storyboard";

const root = process.cwd();

describe("Phase 1 note fields (title/pinned/favorite/version)", () => {
  it("normalizeNote carries title (capped), pinned and favorite from client payloads", () => {
    const owned = new Set<number>();
    const row = normalizeNote(
      {
        client_key: "n1",
        x: 10,
        y: 20,
        w: 200,
        text: "hello",
        title: "x".repeat(300),
        pinned: true,
        favorite: 1,
      },
      "user-1",
      owned,
    );
    expect(row).not.toBeNull();
    expect(row?.title).toHaveLength(200);
    expect(row?.pinned).toBe(true);
    expect(row?.favorite).toBe(true);

    const bare = normalizeNote({ client_key: "n2", text: "t" }, "user-1", owned);
    expect(bare?.title).toBe("");
    expect(bare?.pinned).toBe(false);
    expect(bare?.favorite).toBe(false);
    // version is server-managed: normalizeNote must never stamp one
    expect(bare && "version" in bare).toBe(false);
  });

  it("serializeNote passes Phase 1 fields through only when the backend provides them", () => {
    const base: NoteRow = {
      id: 7,
      client_key: "n1",
      x: 0,
      y: 0,
      w: 232,
      align: "left",
      valign: "top",
      color: "#fff3a6",
      text: "t",
      date: null,
      date_show: false,
      locked: false,
      image_media_id: null,
      drawing_media_id: null,
      audio_media_id: null,
    };
    const plain = serializeNote(base);
    expect(plain).not.toHaveProperty("pinned");
    expect(plain).not.toHaveProperty("title");

    const rich = serializeNote({
      ...base,
      title: "My title",
      pinned: true,
      favorite: true,
      version: 4,
      workspace_id: "11111111-1111-1111-1111-111111111111",
      board_id: "22222222-2222-2222-2222-222222222222",
      tags: ["faith"],
    });
    expect(rich).toMatchObject({
      title: "My title",
      pinned: true,
      favorite: true,
      version: 4,
      workspace_id: "11111111-1111-1111-1111-111111111111",
      board_id: "22222222-2222-2222-2222-222222222222",
      tags: ["faith"],
    });
  });

  it("Supabase mode wires Phase 1 schema with pre-migration fallback", () => {
    const board = readFileSync(join(root, "src/lib/storyboard.ts"), "utf8");
    // '*' selects during the transition (works before and after the SQL lands)
    expect(board).toContain(".select('*')");
    expect(board).toContain("attachSupabaseTags");
    expect(board).toContain("ensureDefaultWorkspaceBoard");
    expect(board).toContain("fetchNoteVersions");
    expect(board).toContain("LEGACY_UPSERT_KEYS");
    // legacy retry keeps sync alive while the Lovable migration is pending
    expect(board).toContain("onConflict: 'user_id,client_key'");

    const api = readFileSync(join(root, "src/lib/storyboard-api.server.ts"), "utf8");
    expect(api).toContain("listSupabaseTags");
    expect(api).toContain("assignSupabaseTag");
    expect(api).toContain("conflicts: storyboardConflicts");
    expect(api).not.toContain("Tags are only available in local (SQLite) mode until the Phase 1 schema is applied.' }, 501);\n    }\n    if (url.pathname === '/api/storyboard')");
  });

  it("SQLite store persists pinned/favorite alongside title/version", () => {
    const store = readFileSync(join(root, "src/lib/sqlite-store.server.ts"), "utf8");
    expect(store).toContain("pinned INTEGER NOT NULL DEFAULT 0");
    expect(store).toContain("favorite INTEGER NOT NULL DEFAULT 0");
    expect(store).toContain("pinned = excluded.pinned, favorite = excluded.favorite");
  });
});
