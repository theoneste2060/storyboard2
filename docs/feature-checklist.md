# Story-Board — Feature Checklist

**Progress: 65 / 80 done** · Generated 2026-12-29 from the Master Spec roadmap.
`[x]` = built and verified locally (tests/build/browser with mocked API where noted).
`[ ]` = not done yet — mostly schema-gated (owner applies `docs/phase-1-schema-proposal.md` in Lovable + supplies staging `.env`).

## Phase 0 — Audit & foundations — 7/9

- [x] Phase 0 technical audit A–N written (`docs/phase-0-technical-audit.md`)
- [x] Node pinned: `.nvmrc` 22.24.0 + `engines >=22.18`
- [x] `.env.example` template; `.env*` gitignored (verified with git check-ignore)
- [x] CI workflow file added (typecheck/lint/test/build) — not yet run on GitHub
- [x] Bun lockfile canonical; audit `package-lock.json` removed
- [x] CI first green run on GitHub (runs for `51516be` and `01dfb5f` both completed success)
- [ ] Phase 1 schema applied in Lovable (workspaces/boards/tags/tasks + note title/pin/favourite/version) — owner action
- [ ] Staging `.env` supplied + real-login end-to-end test — owner action
- [x] Commit the Phase 1 working tree and push to GitHub (`51516be` via SSH key `storyboard-sandbox-test`)

## Freeform board — original stickies preserved — 9/9

- [x] Colorful stickies (pink/yellow/green/blue/purple) with tape + shadows on freeform canvas
- [x] Drag to move, resize handle, colour cycle, lock/unlock
- [x] Create/edit text, creation dates shown on notes
- [x] Image attachments (upload to signed URL), drawing canvas, voice recording
- [x] Lightbox image preview
- [x] Duplicate sticky (board ⧉ button + dashboard reading view)
- [x] Soft delete → Trash panel with Restore (`GET /api/trash`, owner-scoped)
- [x] Keypad lock screen + email-verified password reset page (`/reset-password`)
- [x] Fixed-account login/logout; owner-only media access via 60-second signed URLs

## Board chrome (owner mockup) — 10/10

- [x] Navy header: Add Sticky / Add Image / Sync Now / Settings / Export / Trash / Log out + live sync status
- [x] View tabs: Freeform (default), Grid, List — same records
- [x] Ctrl+K search + All/Images filters on the board
- [x] Fullscreen toggle
- [x] Bottom bar: view select, zoom −/+ with % label, Private chip
- [x] Right rail: live Quick Stats (Notes/Images/Tasks — Tasks counts ☐ stickies)
- [x] JSON export of the whole board (download)
- [x] Backup import — restore a Story-Board JSON file (validated, with confirm)
- [x] 7 Bigogwe photo backgrounds + Cork/Midnight/Ocean/Paper, selectable & persisted
- [x] Board responsive pass (≤640px: 16px inputs, compact chrome)

## Command Center dashboard — JMail structure (`/dashboard`) — 10/10

- [x] Top pill search (Ctrl+K) over loaded stickies
- [x] Sidebar: New sticky compose pill, counted filters (All/Images/Drawings/Voice/Locked/Tasks), hashtag labels (#tag with counts), Freeform board, Trash count
- [x] Overview banner with live counts + greeting/date (collapsible)
- [x] Toolbar: select-all, refresh, Random sticky, media/sort selects, bulk delete, 1–N pagination (25/page)
- [x] Tabs: All stickies / With images (count badge)
- [x] Gmail-style rows: checkbox, colour avatar, title – snippet, media icons, date
- [x] Reading view: full sticky, image/drawing/audio playback, Duplicate, Delete→trash, Open on board
- [x] Compose card (colour picker) saving real stickies via the board API
- [x] Floating dock (Board/Home/Random/Images/Trash) + mobile bottom nav
- [x] Graceful states: loading / signed-out / unconfigured / error

## Sync, security & data safety — 7/9

- [x] Durable pending snapshot per account (localStorage): survives reload before sync
- [x] Offline restore + pending-over-server merge on load; cleared only after successful sync
- [x] Online/offline status messages + auto-resync when pending changes exist
- [x] Origin check, body/media/text/note caps on the API (pre-existing, retained)
- [x] Owner-only RLS on notes/media (pre-existing schema)
- [ ] Per-note version conflict handling (needs schema `version` field)
- [ ] Full backup + restore tested against real Supabase (export + import built & browser-verified with mocked API; real restore pending staging env)
- [x] Undo last delete on the board (Ctrl+Z)
- [x] Undo text edits on the board (Ctrl+Z; snapshot-diff tracker — browser-verified focused and post-sync)

## Views & organization (schema/phase-gated) — 8/13

- [x] Grid view (board) with click-to-jump to sticky
- [x] List views (board rows + dashboard mail rows)
- [x] Kanban view — ☐ To do / ☑ Done / Notes columns from text tasks
- [x] Calendar view by sticky dates + Upcoming due-tasks (board rail + dashboard banner)
- [x] Timeline view grouped by sticky date
- [x] Mind-map view from #hashtags (SVG graph)
- [ ] Multi-board / folders / categories (needs schema boards)
- [x] Hashtag labels (#tag in text: board tag select + dashboard sidebar, with counts)
- [ ] Tags + note_tags tables/UI (needs schema)
- [ ] Pin / favourite / star (needs schema)
- [ ] Note title & version fields wired
- [ ] Archives
- [x] Templates (starter stickies: meeting / to-do / journal / idea)

## Tasks, search, documents, graph & AI — 5/10

- [x] Tasks-lite: Add Task button, ☐/☑ stickies, dashboard Tasks filter + toggle, 📅 due dates (full tasks table awaits schema)
- [x] Reminders/notifications (due-date surfacing built; push notifications pending)
- [x] Client-side instant search (board Ctrl+K + dashboard top search)
- [x] Server search endpoint `GET /api/search` (owner-scoped, tested); instant client search remains primary
- [ ] OCR for images/documents (Phase 3)
- [ ] PDF/document viewer + annotations on documents (Phase 3)
- [x] Knowledge-graph-lite: hashtag mind map on the board (full graph needs link fields)
- [ ] Story-Board AI assistant — panel present, disabled (Phase 4: cited sources + confirmation)
- [ ] Journal / memory archive
- [ ] Collaboration, sharing, invites (by design: private single-user V1)

## Mobile, PWA & production — 9/10

- [x] Mobile board + dashboard layouts verified by screenshot (390px)
- [x] Pending local copy works offline (board restore without server)
- [x] Service-worker PWA shell (`/sw.js` caches app assets; board restores offline from pending snapshot)
- [x] Accessibility basics: visible focus styles, ARIA labels, keyboard-operable lists (full WCAG audit pending)
- [x] Tests: 82/82 pass (12 files)
- [x] TypeScript strict clean (`tsc --noEmit`)
- [x] oxlint clean on all changed files
- [x] Production build passes; preview verified HTTP 200 on `/` and `/dashboard`
- [ ] Published-site verification on Lovable (needs schema/env + publish)
- [x] ESLint consolidated: Prettier plugin removed (0 errors, 6 pre-existing fast-refresh warnings in shadcn files)
