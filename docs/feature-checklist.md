# Story-Board — Feature Checklist

**Progress: 96 / 101 done** · Generated 2026-12-29 from the Master Spec roadmap.
`[x]` = built and verified locally (tests/build/browser with mocked API where noted).
`[ ]` = not done yet — mostly schema-gated (owner applies `docs/phase-1-schema-proposal.md` in Lovable + supplies staging `.env`).

## Phase 0 — Audit & foundations — 7/9

- [x] Phase 0 technical audit A–N written (`docs/phase-0-technical-audit.md`)
- [x] Node pinned: `.nvmrc` 22.24.0 + `engines >=22.18`
- [x] `.env.example` template; `.env*` gitignored (verified with git check-ignore)
- [x] CI workflow file added (typecheck/lint/test/build) — not yet run on GitHub
- [x] Bun lockfile canonical; audit `package-lock.json` removed
- [x] CI first green run on GitHub (runs for `51516be` and `01dfb5f` both completed success)
- [ ] Phase 1 schema applied in Lovable (workspaces/boards/tags/tasks + note title/pin/favourite/version) — owner action if not yet run; app code already wired + pushed with schema-detecting fallback (data flows the moment the migration lands; Lovable type regen recommended but not required). Paste-ready SQL in `docs/phase-1-schema.sql`, steps in `docs/finish-runbook.md` §1
- [ ] Staging `.env` supplied + real-login end-to-end test — owner action; template `.env.example`, runbook §2–§3 (login flow proven end-to-end in SQLite mode)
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

## Board chrome (owner mockup) — 11/11

- [x] Jmail/Gmail theme (jmail.world palette + type): Google Sans/Roboto stack, #202124 text on white/#f8fafd chrome, #1a73e8 actions, #d3e3fd selected pills, #dadce0 borders — board + dashboard tokens (slate/blue scales remapped)
- [x] Header: Add Sticky / Add Image / Sync Now / Settings / Export / Trash / Log out + live sync status
- [x] View tabs: Freeform (default), Grid, List — same records
- [x] Ctrl+K search + All/Images filters on the board
- [x] Fullscreen toggle
- [x] Bottom bar: view select, zoom −/+ with % label, Private chip
- [x] Board right rail (AI Assistant / Upcoming Events / Quick Stats) removed per owner request — live stats + upcoming due-tasks stay on the dashboard
- [x] JSON export of the whole board (download)
- [x] Backup import — restore a Story-Board JSON file (validated, with confirm)
- [x] 7 Bigogwe photo backgrounds + Cork/Midnight/Ocean/Paper, selectable & persisted — photos fit the screen (cover on the viewport layer) and stay fixed while the board scrolls over them; solid Midnight/Ocean/Paper rules restored in Jmail values (#202124 / #174ea6 / #f8fafd)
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
- [x] Floating dock (Messages/Drive/YouTube/Calendar/Contacts) on every signed-in page — dashboard views and the board (raised above the board bottom bar, visible on mobile board too); active-app dot follows the current view and `?page=` is preserved across jumps, including direct loads/refreshes
- [x] Graceful states: loading / signed-out / unconfigured / error

## Sync, security & data safety — 11/12

- [x] Durable pending snapshot per account (localStorage): survives reload before sync
- [x] Offline restore + pending-over-server merge on load; cleared only after successful sync
- [x] Online/offline status messages + auto-resync when pending changes exist
- [x] Origin check, body/media/text/note caps on the API (pre-existing, retained)
- [x] Owner-only RLS on notes/media (pre-existing schema)
- [x] Per-note version conflict handling — every note carries a `version` (SQLite mode today; Supabase adds the column with Phase 1): saves echo the version last seen, a stale base version is skipped server-side and reported in a `conflicts` array instead of overwriting, and the saving client adopts the newer server copy with a notice (board status line / dashboard banner)
- [ ] Full backup + restore tested against real Supabase (export + import built & browser-verified with mocked API; SQLite-mode round-trip re-verified 2026-12-29 across two fresh DBs — text/title/tags/positions/pages identical, stale-version writes conflict; real restore pending staging env, runbook §3.3/§6)
- [x] Undo last delete on the board (Ctrl+Z)
- [x] Undo text edits on the board (Ctrl+Z; snapshot-diff tracker — browser-verified focused and post-sync)
- [x] SQLite fallback DB — when Supabase env is absent (or `SCYLLA_DB_MODE=sqlite`), the whole API runs on a local SQLite file (`node:sqlite`, `SCYLLA_SQLITE_PATH`, default `./data/scylla.sqlite3`): users/sessions/notes/media tables mirroring the Supabase schema, PBKDF2 password hashing, server-side sessions; notes/search/trash/pages-store/media uploads (files under `SCYLLA_MEDIA_DIR`) all work with zero Supabase config. Verified end-to-end with no Supabase anywhere: a 19-case browser sweep (auth, board, compose, quick capture, kanban, uploads, backup export/import, journal, flashcards, contacts, pages, search, archive, calendar) plus an 11-case feature pass. Supabase remains primary when configured; the fallback is dormant in the Cloudflare build
- [x] Auth pages polish — show/hide password toggles + caps-lock hint on `/login`, live strength meter + guidance on signup, remembered email (sign-in/sigh-up success prefill, never the password), error shake + submit spinner, branded `/reset-password` card with numeric-digit strength meter, live match indicator, and expired-link state; board keypad unlock shows PIN dots and shakes on a wrong password. Fixed a latent bug where the router remount swallowed emailed reset-link params after the URL was stripped. Verified in browser: login/signup 9/9, reset 6/6 + invalid state, board keypad 5/5
- [x] Login page protecting everything — `/login` (sign in / create account, glassmorphism over the Bigogwe photo) in both DB modes; the dashboard redirects signed-out visitors to `/login?next=…`, the board keypad accepts password-only login (single-account shortcut), a Sign out button sits in the shell's Private workspace card and on the board header, and every `/api/*` endpoint requires a valid session (401 otherwise). Email password-reset is Supabase-mode only
- [x] Account & security page (`/dashboard?view=account`, linked from the Private workspace card) — change password while signed in in both DB modes (current password verified first; SQLite mode also signs out all other sessions), plus a complete Profile card — display name and avatar photo (upload/change/remove) persisted in both modes (SQLite `users.display_name`/`avatar_media_id` columns; Supabase auth user_metadata) and reflected across the shell (top-bar avatar, Private workspace card, greeting), member-since and storage-mode shown — a universal Sign out button at the top of the page (both DB modes, posts to `/api/auth/logout` then redirects to `/login`; the `/logout` page does the same when visited directly) and an active-session list with revoke/sign-out in SQLite mode (Supabase mode shows an explanatory note)

## Views & organization (schema/phase-gated) — 17/17

- [x] Grid view (board) with click-to-jump to sticky
- [x] List views (board rows + dashboard mail rows)
- [x] Kanban view — ☐ To do / ☑ Done / Notes columns from text tasks, with ✓ done/reopen buttons on task cards (Kanban, List, Timeline, Grid) — recurring completions spawn the next occurrence via the board spawner; drag & drop task cards between To do and Done (Notes column refuses drops so task markers are never silently stripped); clicking a card/row still jumps to freeform
- [x] Verse flashcards — study page (`/dashboard?view=flashcards`, Apps menu) built from 📖-headed / reference-first-line / #BibleStudy verse stickies (any sticky with a `---`/`back:` split works too): 3D flip card (reference → verse), grade **Still learning** / **Know it**, Leitner spaced repetition in localStorage (boxes due +1/+3/+7/+14 days, overdue first, unseen due today), stats (verses/due/mastered), practice-all mode, and an Add-verse form that saves new verse stickies; board gained a 📖 Verse template
- [x] Calendar view by sticky dates + Upcoming due-tasks (calendar year/month/week/day + dashboard banner)
- [x] Timeline view grouped by sticky date
- [x] Mind-map view from #hashtags (SVG graph)
- [x] Multi-board / folders / categories — board pages are the boards (synced in both DB modes via `/api/pages-store`): pages now carry an optional `folder` (prompted on create, blank = ungrouped), the sidebar Pages menu groups pages under folder headings, the board picker shows `Folder / Page`, and folders round-trip through both stores (dashboard + board sanitize mirrors) and server sync; pages/folders are fully editable and deletable — sidebar ✎/🗑 per page (rename + move folder) and per folder (rename / delete = ungroup, pages kept), Drive folder chips carry the same actions, and the board's rename prompt now edits name + folder (Main protected; deleting a page moves its stickies to Main); categories are the hashtag Labels + proper Tags
- [x] Hashtag labels (#tag in text: board tag select + dashboard sidebar, with counts)
- [x] Tags + note_tags tables/UI — real `tags`/`note_tags` tables in SQLite mode (`/api/tags`, `/api/note-tags` assign/remove, `/api/tags/delete`; Supabase mode returns an honest 501 until the Phase 1 tables land): assign/remove tags in the reading view, filter the dashboard from the sidebar **Tags** section with per-tag counts; proper tags sit beside the legacy #hashtag labels
- [x] Pin / favourite / star — ★ text convention: sidebar **Important** filter + count, ☆/★ toggle in the reading view, amber ★ badge on rows (works without the Phase 1 schema)
- [x] Sidebar dropdown sections — **Library** and **Labels** collapse/expand with a chevron; Board links (Freeform board, Trash) stay visible
- [x] Sidebar **Pages** menu — collapsible dropdown linking every page (All pages, Main, …) with per-page sticky counts; selecting a page sets `?page=` (preserved across dock jumps and views), **+ New page** creates and opens a page; URL/localStorage reads moved to mount effects so there is no hydration mismatch
- [x] Board pages sync across devices — pages + assignments (+ embedded `updatedAt`) stored server-side via `/api/pages-store` (hidden notes row, excluded from sticky lists/search/trash); dashboard and board reconcile last-write-wins on load and push on change (debounced), localStorage remains the offline/instant copy
- [x] Note title & version fields wired — explicit `title` (reading-view editor; overrides the first-line derivation everywhere) and `version` on the note model in SQLite mode, threaded through the board sync payload, dashboard payloads and both API serializers; Supabase mode ignores them until the Phase 1 columns land
- [x] Archives — `archived:` marker line on the sticky (text convention, no schema): archived stickies leave the dashboard lists/search/counts, Today brief, hashtag labels and every board view (freeform/Kanban/List/Timeline/Grid/Calendar via `filterNotes`), keeping pages/tags/media intact; archive from the reading view or the board toolbar (🗄, undo-tracked), restore/delete from the dashboard's Library → Archived section (counted, chip on rows)
- [x] Templates (starter stickies: meeting / to-do / journal / idea)

## Tasks, search, documents, graph & AI — 11/12

- [x] Tasks-lite: Add Task button, ☐/☑ stickies, dashboard Tasks filter + toggle, 📅 due dates (full tasks table awaits schema)
- [x] Reminders/notifications (due-date surfacing built; push notifications pending)
- [x] Recurring tasks + Today brief — write `every week`, `every 2 weeks`, `weekly`, or `every Mon/Wed/Fri` in a ☐ task sticky; completing it on the dashboard — or by checking it off in its freeform textarea on the board — spawns the next open occurrence with the due date advanced (beside the completed sticky, same page; month-end clamped, missed occurrences skipped when completing late, page assignment copied). Dashboard rows show Due today / Overdue / Due MM-DD badges and a repeat icon; the reading view shows the recurrence + next date. The **Today brief** at the top of the dashboard lists overdue tasks, due-today tasks, stickies dated today, coming-up tasks (next 7 days), and one random ★ important sticky ("Another one" reshuffles it); opt-in browser notifications (`scylla_notify`, once per overdue/due-today state per day) plus an app badge (overdue + due today) keep it visible when the tab is closed. Recurrence helpers are mirrored on the board (`public/storyboard-text-tools.js`), including `recurrenceSpawnForCompletion` used by the board spawner (`public/storyboard-recurrence.js`)
- [x] Client-side instant search (board Ctrl+K + dashboard top search)
- [x] Server search endpoint `GET /api/search` (owner-scoped, tested); instant client search remains primary
- [x] OCR for images (Phase 3) — on-device Tesseract.js (lazy-loaded from CDN on first use, nothing bundled) reads the words in a screenshot/photo sticky from the reading view; the result drops into the searchable `text in image:` editor (review, then save). In-document OCR still pending
- [x] Searchable voice notes & screenshots — a `transcript:` block (voice) or `text in image:` block (screenshot/photo) saved on the sticky makes its spoken/shown words match dashboard search, board Ctrl+K and server search; reading view edits it with optional Web Speech dictation (typed/pasted fallback), titles/snippets strip the block, rows carry a 🔎 chip, and recurrence/due parsing ignores transcript words; on-device Whisper (Transformers.js, lazy-loaded) auto-transcribes board voice recordings and offers one-click transcription in the reading view
- [x] PDF viewer + annotations (Phase 3) — Drive stickies now carry their mime in the marker (`drive-file:<id>:<category>:<mime>`); opening a PDF sticky renders it inline (embed, with an Open/download button) and 📝 annotations typed below are saved on the sticky and listed under the document. Other document types still open/download externally
- [x] Knowledge-graph-lite: hashtag mind map on the board (full graph needs link fields)
- [x] Story-Board AI assistant — Ask-my-board panel (`/dashboard?view=assistant`, top-bar Story AI button + board ✨): on-device semantic search (Transformers.js embeddings, content-hash cache, keyword fallback) ranks stickies locally, then an optional free-tier LLM (Groq/Gemini/OpenRouter, server-held key via env) answers with cited sources; without a key it degrades to search-only
- [x] Journal / memory archive — dedicated Journal page (`/dashboard?view=journal`, in the dock + Apps sidebar): one dated entry per day saved as a `📔 Journal — YYYY-MM-DD` + `journal:` marker sticky (prompts seeded; edits update the same sticky), entries from the board's 📔 Journal template recognised too, month-by-month memory archive, and an "On this day" resurfacing strip for same-day entries from earlier years
- [ ] Collaboration, sharing, invites (by design: private single-user V1 — decision recorded with Phase-2 sketch in `docs/finish-runbook.md` §4)

## Google-app dashboard & cross-app tags (new request) — 10/10

- [x] Drive page (`/dashboard?view=files`): upload documents (pdf/office/odf/txt/csv/md/json/rtf), images (jpg/png/gif/webp/bmp/avif), zip/rar/7z archives, videos (mp4/webm/mov/avi/3gp/mpeg) and audio — folders = board pages, multi-type "Add new" upload, 25 MB cap; reading view plays videos, embeds nothing for docs and shows an Open card instead; every file card carries ✎ rename (edits the sticky's filename line) and 🗑 delete (sticky to Trash + stored blob removed via `DELETE /api/media/:id`, refused while another live sticky or your profile photo uses the file), and board Trash gained permanent **Delete forever** / **Empty trash** (`POST /api/trash/delete`, both DB modes, blobs cleaned up once unused)
- [x] YouTube page (`/dashboard?view=watch`): primary “Add new” (saves a link) + Add link / Add screenshot; watch tiles with real YouTube thumbnails, uploaded videos playable inline
- [x] Calendar traces years, months, weeks, days: Year (12 mini-months, notes counted + highlighted, drill-down), Month (grid), Week (7 day columns with chips, Today highlight), Day (full agenda list) — prev/next/Today navigation at every scale, "+ Add new" creates a sticky on the anchored date
- [x] Messages has its own page (`/dashboard?view=messages`, dock-linked): full message list with "Add new" (compose) + "Screenshot" actions; home dashboard keeps Overview + inbox
- [x] Every dock page has a page-specific "Add new": Messages → compose, Drive → file upload, YouTube → add link, Calendar → new dated activity (board calendar bar, lands focused in freeform), Contacts → contact form
- [x] Contacts page (`/dashboard?view=contacts`): "Add new" opens a form (name/email/phone/notes) saved as a contact sticky (`contact:` marker text, syncs everywhere, page-filtered like everything else); saved contacts list with mailto/tel links + delete, above the hashtag topics directory
- [x] "All pages" chip carries a grid icon on every app page (PagesChipsRow)
- [x] Tag ↔ page relationship: visiting a page (e.g. Kilanja) shows everything posted there across Drive, Messages and YouTube — assignment + `#hashtag` name matching (`#BibleStudy` ↔ "Bible Study"), dock links carry `?page=` across all apps
- [x] Board tools icons-only with names on hover, grouped Google-Docs-style with dividers (create / data / settings on header; views / search / tags+pages / filters on toolbar) — CSS tooltips + aria-labels, mobile-friendly
- [x] Sidebar **Apps** dropdown links every useful page (Messages, Drive, YouTube, Calendar, Contacts) with brand icons, active-page pill highlight (SSR-safe mount gate) and `?page=` preserved across jumps

## Mobile, PWA & production — 10/11

- [x] Mobile board + dashboard layouts verified by screenshot (390px)
- [x] Pending local copy works offline (board restore without server); offline-first rhythm (~90% offline / ~10% online backup): edits save to the device instantly, the server syncs on a daily cadence plus catch-ups on load/reconnect/close — after a device crash the local pending work syncs on next open, after device loss the last daily server sync remains; dashboard adds an offline read-cache + write outbox, pages/tags queue locally too
- [x] Service-worker PWA shell (`/sw.js` caches app assets; board restores offline from pending snapshot); SW registers from the React app too, auto-reloads once when a new shell takes over, and offline navigation to uncached pages lands on the branded `/offline.html` fallback; installed-app icons fully opaque/full-bleed (180 touch PNG for iOS, 192/512 `any` + 512 maskable for Android/desktop, brand favicon.ico/svg) so the installed app always shows the Scylla “S”, never the browser icon; the same S icon is the in-app brand everywhere — dashboard header, login, board header/unlock screen — and the animated page loader (boot splash + route pending: pop-in/bob/expanding ring, reduced-motion safe)
- [x] Quick capture — press **N**/**Alt+N** on any signed-in page (dashboard + board) to capture a sticky (Ctrl+Enter saves, Esc closes, date picker); PWA **Install Scylla** button in the sidebar (Chromium prompt + iOS Safari Add-to-Home-Screen guidance, offline banner in the sidebar); manifest app shortcuts (Board / Journal / Ask AI / Files) + rich-install screenshots; Web Share Target — sharing to Scylla opens the composer prefilled (`?title=&text=&url=`, params cleaned after read)
- [x] Accessibility basics: visible focus styles, ARIA labels, keyboard-operable lists (full WCAG audit pending)
- [x] Tests: 268/268 pass (27 files)
- [x] TypeScript strict clean (`tsc --noEmit`)
- [x] oxlint clean on all changed files
- [x] Production build passes; preview verified HTTP 200 on `/` and `/dashboard`
- [ ] Published-site verification on Lovable (needs schema/env + publish; checklist ready in `docs/finish-runbook.md` §5)
- [x] ESLint consolidated: Prettier plugin removed (0 errors, 6 pre-existing fast-refresh warnings in shadcn files)
