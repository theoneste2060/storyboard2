# Current work
- [x] Add the unlock keypad, remove account controls, and use a solid light-sky-blue unlock background.
- [x] Add email-verified recovery and a 12–72 digit password form for the fixed-email account; validation and recovery-only updates passed tests and mocked browser checks.
- [ ] Owner sets the new numeric password: waiting for the owner to use their email link.
- [x] Import and verify the uploaded private storyboard, notes and media.
- [x] Publication requested; expected URL: https://tale-weaver-board.lovable.app.
- [ ] Existing records, users and media: waiting for exports or permission to skip.
- [ ] Real email confirmation: waiting for a user to verify the email link.
- [ ] Uploaded offline mode and Vercel analytics: not migrated to this host.
- [x] Replace note controls, default creation dates, and attachment removal; verify persistence and locked notes.

---

# Phase 1 — Core experience (Master Spec; started 2026-12-29)

Owner decisions (2026-12-29): stay on Lovable hosting · Lovable-managed schema workflow ·
owner will provide staging env · full Phase 1 scope. See
`docs/phase-0-technical-audit.md` (§I–N) and `docs/phase-1-schema-proposal.md`.
- [x] Foundations: `.nvmrc` (Node 22.24.0) + `engines>=22.18`, `.env.example`, `.env*` gitignored, CI workflow (typecheck/lint/test/build), audit-generated `package-lock.json` removed (Bun lockfile is canonical)
- [x] App shell: navy top nav, collapsible sidebar, mobile bottom nav (`src/components/layout/app-shell.tsx`)
- [x] Command Center dashboard (`/dashboard`): greeting/date, board stats, quick capture (saves a real sticky via existing API), instant search over loaded stickies, recent stickies — all from existing note fields, no fake data
- [x] Tests: 41/41 pass (7 new dashboard-helper tests); `tsc` clean; oxlint clean on new files; production build passes
- [ ] Owner applies Phase 1 schema proposal in Lovable (workspaces/boards/note fields/tags/tasks-lite), then regenerate types
- [ ] Owner drops staging `.env` (from `.env.example`, gitignored) into the workspace for real-login E2E
- [x] Trash/restore UI + `GET /api/trash` over existing soft-delete flag (no schema change); duplicate sticky (⧉ button, uploaded media IDs shared, data-URL media copied)
- [x] Sync hardening (schema-independent part): durable per-account pending snapshot in localStorage (`saveLocal` now persists), offline restore + merge on load, clear after successful sync, online/offline status + auto-resync when pending exists; `public/storyboard-sync-state.js` pure helpers + store factory, extracted `storyboard-trash.js`/`storyboard-settings.js` keep `storyboard.js` under the 600-line lint limit
- [x] Board responsive pass: `@media (max-width:640px)` in board markup (16px inputs to prevent iOS zoom, compact header, modal width), drawing canvas shrink rule; mobile board verified by screenshot
- [x] Tests after Increment 2: 57/57 pass (10 files; +11 sync-state, +4 duplicate/note-state, +3 trash API), `tsc` clean, oxlint clean on all changed files, production build passes, browser flow verified with mocked API (add → reload before sync → merged → sync clears pending; duplicate; trash restore)
- [x] Mockup chrome (owner mockup, 2026-12-29): navy header (Add Sticky/Image/Task/Sync/Settings/Export, live sync status), view tabs + Ctrl+K search + All/Images filters, bottom bar (Freeform/Grid/List select, zoom +/-, Cork/Midnight/Ocean/Paper backgrounds persisted, Private chip), right rail (Quick Stats live counts; AI Assistant + Upcoming Events labelled Phase 4/2 placeholders, no fake data). Grid/List render the same records; clicking a card/row jumps back to the sticky on the freeform board. Kanban/Calendar/Timeline/Mind Map tabs present but disabled until their phases (need status/due-date schema). Export downloads real board JSON.
- [x] Tests after Increment 3: 62/62 pass (11 files; +5 chrome helper tests), oxlint clean, production build passes, browser flow verified with mocked API (stats 3/1/—, Grid 3 cards, List 3 rows, Ctrl+K search filter, Images filter, ocean background, 120% zoom label, JSON export download, mobile rail hidden)
- [x] JMail structure (owner request, learned from jmail.world): `/dashboard` rebuilt in that layout — white top bar with pill search (Ctrl+K) + Story AI (Phase 4, disabled) + apps menu + avatar; light sidebar with Compose-style "New sticky" pill, counted nav (All stickies/Images/Drawings/Voice/Locked/Freeform board/Trash with real counts), Labels section (Important/Tasks disabled until schema); Overview banner with live counts + random-sticky link; toolbar (select-all, refresh, Random sticky, media/sort selects, bulk delete, 1–N of N pagination); All stickies / With images tabs; Gmail-style rows (checkbox, colour avatar, title – snippet, media icons, date); reading view with Duplicate/Delete/Open on board; Gmail-style compose card; floating bottom dock (Board/Home/Random/Images/Trash). Board (`/`) keeps its Increment-3 chrome. Verified: tsc clean, oxlint clean, 62/62 tests, build passes, mocked-API browser flow (list→reading, tabs, search, compose→real POST, mobile)
- [ ] Wire schema fields into API + board (title/pin/favorite/version/board/tags/tasks) — blocked on owner applying schema proposal + regenerate types
- [ ] Per-note version conflict check — blocked on schema `version` field; whole-board sync caps unchanged (1,000 notes / 2 MB body / 20,000-char text)
- [x] Batch A–E non-schema completion (2026-12-29): ☐/☑ text tasks + 📅 due dates + #hashtags; Kanban/Calendar/Timeline/Mind Map board views; Upcoming rail/banner; Add Task; templates; backup import; Ctrl+Z delete undo; dashboard Tasks filter/toggle + hashtag labels; owner-scoped `GET /api/search`; `/sw.js` shell cache; ESLint Prettier plugin removed (0 errors). Browser-verified with mocked API; real Supabase restore still waits for the staging env
- [x] Text-edit undo (2026-12-29): snapshot-diff undo tracker (`createUndoTracker` in `public/storyboard-text-tools.js`) records board text edits and deletes; Ctrl+Z reverts the last text edit (focused or after sync) or restores the last deleted sticky; mocked-API browser-verified
- [x] Phase 1 working tree committed and pushed to GitHub on `main` (`51516be`, SSH key `storyboard-sandbox-test`); CI run started on push
