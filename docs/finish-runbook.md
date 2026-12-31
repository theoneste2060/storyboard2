# Finish runbook — the last 5 checklist items

**Status 2026-12-29:** 96/101 done and shipped. Everything that can be built,
tested, and verified from the agent side **is done**. The remaining 5 items
need one of: Lovable project access (schema + publish) or Supabase staging
keys (env) — both owner-only by design (schema changes are Lovable-managed;
secrets never enter chat or git). This runbook makes each item a
copy-paste action of a few minutes, in order.

| # | Checklist item | Agent-side state | Owner action left |
|---|---|---|---|
| 1 | Phase 1 schema in Lovable | ✅ SQL paste-ready (`docs/phase-1-schema.sql`) + app code wired & pushed (schema-detecting fallback) | Paste + run in Lovable (~3 min) if not yet applied |
| 2 | Staging `.env` + real-login test | ✅ Template ready (`.env.example`); login flow proven end-to-end in SQLite mode | Fill values from Lovable (~2 min) |
| 3 | Full backup + restore vs real Supabase | ✅ Mechanism proven by round-trip on fresh DBs (below); same client export/import works against Supabase | Re-run against staging once #1+#2 done (agent does this) |
| 4 | Collaboration / sharing | 📋 Decision recorded: deliberately out of V1 (see §4) | None — revisit for Phase 2 |
| 5 | Published-site verification on Lovable | ✅ Checklist prepared (see §5); production build verified locally many times | Publish, then run §5 (agent can drive it once URL is public) |

---

## 1. Apply the Phase 1 schema in Lovable (owner, ~3 minutes)

1. Open the Story-Board project in Lovable → Supabase/SQL editor.
2. Open `docs/phase-1-schema.sql`, copy everything between the
   `>>> PASTE FROM HERE` and `<<< PASTE TO HERE` markers, paste, **Run**.
   (Additive only: new `workspaces`/`boards`/`tags`/`note_tags`/`tasks`
   tables + `notes.title/pinned/favorite/version/workspace_id/board_id` +
   backfill + RLS. Data-safe; rollback = revert app release.)
3. Run the verification queries at the bottom of the same file. Expected:
   `notes_without_workspace = 0`, `notes_without_board = 0`,
   `default_boards = 1` for every owner, `notes_with_image` unchanged, and
   (if you ran `text_hash` before) an identical hash.
4. Let Lovable regenerate Supabase types and sync to GitHub (recommended so
   `types.ts` stays truthful; the app code already detects the schema at
   runtime, so this is not required for data to flow). Done when
   `src/integrations/supabase/types.ts` contains `boards`, `workspaces`,
   `tags`, `note_tags`, `tasks` and the new `notes` columns.

## 2. Staging env (owner, ~2 minutes)

In Lovable project secrets set (API section of the Supabase project):

- `SUPABASE_URL` and `VITE_SUPABASE_URL` = project URL
- `SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PUBLISHABLE_KEY` = publishable key

For local staging tests, copy `.env.example` to `.env` in the workspace and
fill the same four values there. **Never** paste secrets into chat and never
add a service-role key — the app only needs the publishable key + user
sessions (`.env*` is gitignored).

Then reply **"schema applied"** (and "env supplied" when step 2 is done,
without sending values).

## 3. Agent wiring — DONE (pushed); staging tests next

1. ✅ **Supabase mode wired to the Phase 1 schema** (landed in git): note
   selects return title/pinned/favorite/version/workspace/board via `*`
   during the transition, `normalizeNote` carries title/pin/favourite,
   POST /api/storyboard applies optimistic-concurrency version checks +
   stamps default workspace/board, `/api/tags` + `/api/note-tags` are real
   implementations, and tag names ride along on every note fetch. Until the
   SQL is applied, writes retry with legacy columns only — production works
   either way and lights up the moment the migration lands. SQLite mode
   gained matching pinned/favorite columns; parity verified end-to-end
   (create/toggle/version/tags) plus Vitest 265/265, lint 0/0, build OK.
2. **Real-login end-to-end test** against staging: signup → login → board
   unlock → wrong-password rejection → password change.
3. **Backup/restore against real Supabase**: same protocol proven locally
   (see §6) — export from staging account A, import into a fresh staging
   account, diff text/title/tags/pages.
4. Tick the corresponding `docs/feature-checklist.md` items.

## 4. Collaboration / sharing — recorded V1 decision

**Decision (owner-approved scope): private single-user app for V1.**
Sharing/invites are deliberately *not* built yet — the app's core promise
is "your private sticky board", every table is owner-scoped by RLS
(`user_id = auth.uid()`), and half-built sharing against an unapplied
schema would be a security liability, not a feature.

Phase 2 sketch (when there's a real second user): `workspace_members
(workspace_id, user_id, role)` + email invite tokens, RLS extended from
owner-only to member roles, boards shared via `boards.workspace_id`. The
Phase 1 schema already carries the `workspaces`/`boards` structure this
needs, so nothing built now blocks it.

## 5. Published-site verification (after Publish in Lovable)

Open the published URL and confirm, in order:

- [ ] `/` loads with the Scylla loader, redirects signed-out visitors to `/login`
- [ ] `/login`: eye toggle, caps-lock hint, signup strength meter, remembered email after first sign-in
- [ ] Sign up → lands on `/dashboard`; create a sticky; reload — it persists
- [ ] `/board`: keypad unlock with the account password (PIN dots track digits; wrong PIN shakes); board edits persist after reload
- [ ] PWA: install prompt appears / app installs with the S icon; airplane-mode reload still opens the board from cache
- [ ] `/reset-password` without a link shows the branded expired-link card
- [ ] DevTools → Application → Service Workers shows an active worker (`storyboard-shell-v26` or newer in Cache Storage)

## 6. Backup/restore evidence (agent-verified 2026-12-29, SQLite mode)

Round-trip executed against two freshly created databases through the real
API (the same reads/writes the client backup export/import uses):

- Seeded DB-A: account + 3 notes (titles, server-managed versions), tags
  `faith`/`goals` with assignments, pages-store (2 pages + assignments).
- Verified server contract: accepted update bumps version 1→2; a stale
  base-version write is rejected and reported as a conflict (text kept).
- Exported DB-A → imported into fresh DB-B (fresh signup; wrong password
  correctly 401) → **text, title, tags, positions and pages-store
  identical**; version counters restart at 1 by design after a restore to
  a fresh account (they are per-account concurrency counters, not content).
- Known boundary: the backup JSON carries note data + tags + pages — media
  *files* live in storage (Supabase bucket / SQLite media dir). Restoring
  into the **same** project keeps images working; restoring into a
  **different** project also requires copying the media files over.
  The Supabase run (§3.3) re-proves the same protocol against real staging.
