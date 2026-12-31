# Owner apply checklist — unblock Phase 1 schema features

Status checked 2026-12-29: `src/integrations/supabase/types.ts` still only has
`media`/`notes` with the old columns, and no staging `.env` exists in the
workspace. The features below stay blocked until steps 1–3 are done. Takes
~10 minutes in Lovable.

**Fast path:** `docs/finish-runbook.md` — paste-ready SQL is
`docs/phase-1-schema.sql` (single block between the PASTE markers, with
verification queries). This file remains the detailed reference.

## 1. Apply the migration in Lovable

The SQL is ready-made in `docs/phase-1-schema-proposal.md` (§ "SQL to apply",
single additive migration: `workspaces`, `boards`, `notes.title/pinned/
favorite/version/workspace_id/board_id`, `tags`, `note_tags`, `tasks` + RLS).

1. Open the Story-Board project in Lovable → backend/Supabase panel.
2. Open the SQL editor and run the **entire** SQL block from the proposal once.
3. Run the proposal's verification queries. Expected:
   - `notes_without_workspace = 0`, `notes_without_board = 0`
   - exactly 1 default workspace/board per owner
   - note-text hash unchanged from before the migration

## 2. Regenerate types + sync to GitHub

After the migration, let Lovable regenerate Supabase types and sync to
GitHub. Done when `src/integrations/supabase/types.ts` contains `boards`,
`workspaces`, `tags`, `note_tags`, `tasks` and the new `notes` columns
(`title`, `pinned`, `favorite`, `version`, `board_id`, `workspace_id`).
(The agent can also fetch this from `origin/main` — just say "schema applied".)

## 3. Supply the staging `.env` (workspace only, never commit)

Copy `.env.example` to `.env` in the workspace and fill in the values from
Lovable/Supabase project settings (API section):

- `SUPABASE_URL` + `VITE_SUPABASE_URL` = your project URL
- `SUPABASE_PUBLISHABLE_KEY` + `VITE_SUPABASE_PUBLISHABLE_KEY` = publishable key

Do **not** paste secrets into chat and never add a service-role key.
`.env*` is gitignored, so it cannot be committed by accident.

## 4. Tell the agent

Reply **"schema applied"** (and "env supplied" once step 3 is done, without
sending any values). The agent will then immediately:

- wire `title` / `pinned` / `favorite` / `version` (+ per-note conflict check)
  through the API, board and dashboard;
- add workspace/board scoping (multi-board) and real `tags`/`note_tags` + tasks-lite;
- run a real-login end-to-end test and the full backup/restore test against
  Supabase, then tick the corresponding items in `docs/feature-checklist.md`.

Until step 2 lands in `types.ts`, wiring these fields would break the strict
typecheck — that is the only reason they are not coded yet.
