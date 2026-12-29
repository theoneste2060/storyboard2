# Story-Board — Phase 0 Technical Audit

**Date:** 2026-12-29 · **Phase:** 0 — Technical audit (per Master Spec Part 10)
**Status:** ✅ Audit complete · ⏸ No code, schema, or data changes made · **Phase 1 prepared, awaiting approval**
**Repo audited:** `theonestedev/storyboard2` @ `fb59ff2 initial commit` (only commit; branch `main`)
**Audit artifacts (workspace, not committed):** `storyboard-preview.png` (lock screen), `storyboard-dashboard.png` (board, sample stickies added in an automated browser only), `storyboard-mobile-board.png` (390×844)

> Scope note: This audit was done against a fresh clone **without** Supabase environment
> variables, so live login/data flows could not be exercised end-to-end (see §E/H).
> Everything below is from code inspection + executed tests/builds, not assumptions.

---

## Verification baseline (actually run, Node v22.24.0)

| Check | Command | Result |
|---|---|---|
| Unit/integration tests | `npm test` (Vitest) | ✅ **34/34 passed**, 7 files |
| Typecheck | `npx tsc --noEmit` (strict, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) | ✅ Clean |
| Lint (repo script) | `npm run lint` (oxlint, 245 rules, 89 files) | ✅ 0 warnings / 0 errors — **requires Node ≥22.18** (TS config); failed on Node 22.14 |
| ESLint (not the lint script) | `npx eslint .` | ❌ 1,411 errors / 6 warnings — overwhelmingly Prettier formatting drift (see §H) |
| Production build | `npm run build` | ✅ Success → `.output/` (2.9 MB), Nitro `cloudflare-module` preset, worker `theoneste2060-storyboard2`. Client chunk 605 kB / 180 kB gzip → >500 kB warning |
| Dependency audit | `npm audit` | 2 high (dev-only: `jsdom`/`parse5`), 4 moderate (dev chain: `drizzle-kit`→`esbuild`); 0 critical |
| Live preview smoke | Dev server on `:8080`, desktop + mobile screenshots | Board loads; `/api/me` returns **500 locally** because Supabase env vars are absent |

---

## A. Technology stack report

| Layer | Actual finding |
|---|---|
| Frontend framework | **React 19 + TanStack Start (SSR) + TanStack Router** (file-based routes, `src/routes/`). React Query is wired in the root but **unused** (no `useQuery` anywhere) |
| Board UI | **Vanilla JS + raw HTML/CSS**, by design (see `AGENTS.md`): markup in `src/lib/storyboard-markup.html` injected via `dangerouslySetInnerHTML` on `/`; behaviour in `public/storyboard*.js` (6 modules, ~860 lines) loaded as a plain module script |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`, tokens in `src/styles.css`) + a full **shadcn/ui kit (46 component files, Lucide)** — **none of it is imported outside `src/components/ui/`**. The board itself uses its own inline `<style>` block, not Tailwind |
| Build tooling | Vite 8 (Rolldown) via `@lovable.dev/vite-tanstack-config@2.31.0` — do **not** add plugins manually (config header warns of duplicates). `vite-tsconfig-paths` usage triggers an upgrade notice only |
| Backend framework | TanStack Start **server routes** (`src/routes/api/**`, `src/routes/auth/callback.tsx`) all delegating to one dispatcher: `storyboardApi()` in `src/lib/storyboard-api.server.ts` |
| Database | **Supabase Postgres** (project `gbayxbnwtkfwcageauzp` per `supabase/config.toml`). Migrations live in `drizzle/migrations/0000_create_storyboard.sql`; `drizzle/schema.ts` is auto-generated and blank |
| Auth | Supabase Auth (email + numeric password), `@supabase/ssr` cookie sessions — see §E |
| File storage | Supabase Storage bucket `storyboard-media`, private, owner-folder paths, signed upload URLs |
| Hosting/deployment | Lovable-published (roadmap: expected URL `https://tale-weaver-board.lovable.app`); local build targets **Cloudflare Workers** via Nitro. No CI (`.github/` absent) |
| Packages/runtime | **Bun is the intended manager** (`bun.lock`, `bunfig.toml` with 24h supply-chain guard). npm also works. **Node ≥22.12** required by TanStack/Supabase packages, **≥22.18** for oxlint's TS config. No `.nvmrc` / `engines` field pins this |
| Validation | `zod` on the server (body records, note normalization), extensive manual clamping in `src/lib/storyboard.ts` |

Dependency count: 54 prod + 26 dev declared (704 total in tree). The prod list is inflated by the
unused shadcn/Radix/Recharts/Embla kit — installed and audited, but not bundled.

## B. Existing application architecture

```
Browser (React shell, TanStack Router; route "/" mounts board markup + script)
  └─ public/storyboard.js (+ media / zoom / selection / note-state / password-reset)
       ├─ GET  /api/me ................ session probe → show/hide keypad lock
       ├─ POST /api/auth/login ........ keypad unlock (fixed account)
       ├─ GET|POST /api/storyboard .... load / whole-board sync (debounced 900 ms)
       ├─ POST /api/media/upload ...... → signed Supabase Storage PUT (data-URL → blob)
       └─ POST /api/auth/reset-request · /api/auth/logout
TanStack server routes (src/routes/api/**)
  └─ storyboardApi()  src/lib/storyboard-api.server.ts   ← single dispatcher for ALL APIs
       ├─ Origin check (non-GET) · 2 MB body cap · fixed-account gate
       ├─ @supabase/ssr server client (user session cookies) → auth.* / notes / media
       └─ src/lib/storyboard.ts — normalizeNote / serializeNote / fetchNotes / ownedMediaIds
Supabase: Postgres (notes, media + RLS) · Auth · Storage bucket storyboard-media
```

Key architectural facts:

- **One board, one account.** Every note/media row belongs directly to a `user_id`. There are
  no `workspaces`/`boards` tables yet (Spec §3.2 asks for workspace-ready IDs from the start —
  currently absent).
- **Whole-board sync.** The client always sends *all* notes + deleted keys; the server upserts
  them all and returns the full list. Simple and consistent for one user; see §F for limits.
- Server-function scaffolding (`auth-middleware.ts`, `client.server.ts` service-role client,
  `cron-auth.ts`) exists from the Lovable template but is **unused** by the app — dead weight,
  and the service-role helper should stay unused or be removed deliberately.
- `src/server.ts` wraps SSR errors into a friendly 500 page; `src/start.ts` adds CSRF
  middleware for server functions (the app actually uses server *routes*).

## C. Feature inventory (against Master Spec modules)

| Spec module | Status | Evidence in code |
|---|---|---|
| 1 Command Center / dashboard | ❌ Absent | Only routes: `/`, `/reset-password`, `/auth/callback` |
| 2 Freeform board | ⚠️ Core exists | Drag, resize (width), 6-colour cycle, lock, delete, text edit, creation date, single-select, zoom (Ctrl-wheel + pinch), lightbox. **Missing:** custom colours (UI cycles palette only), pin/favourite, duplicate, multi-select/group, connectors, context menus, undo/redo, shortcuts, minimap, grid snap, board backgrounds, minimap |
| 3 Alternative views | ❌ Absent | No kanban/grid/list/calendar/timeline/mind-map |
| 4 Organization | ❌ Absent | No boards/folders/categories/tags/favourites/archives/templates (only soft-delete flag, no trash UI) |
| 5 Tasks/reminders | ❌ Absent | No task fields anywhere in schema or UI |
| 6 Calendar | ❌ Absent | No events model or UI |
| 7 Search | ❌ Absent | No search UI or full-text index (grep hits are `URLSearchParams`) |
| 8 Images/documents | ⚠️ Partial | Images (file picker, drag-drop, paste), drawing canvas, voice recording, attachment removal, signed private storage. **Missing:** documents, multiple attachments per note (max 1 image + 1 drawing + 1 audio), captions/annotations, OCR, client size pre-check, thumbnails |
| 9 Relationships/graph | ❌ Absent | No links/connectors |
| 10 AI assistant | ❌ Absent | No AI code, provider, or settings |
| 11 Journal/memory | ❌ Absent | Notes have a date field only |
| 12 Security/backup | ⚠️ Partial | RLS + owner checks (good); **no** export, backup/restore, audit log, version history, account deletion |
| Auth/keypad | ✅ Exists | Numeric keypad lock, show/hide password, email recovery with 12–72 digit rule, fixed-account enforcement, logout |
| PWA | ⚠️ Partial | `manifest.webmanifest` (standalone) but **no service worker** → no offline; icons point at Lovable asset-proxy paths (`/__l5e/assets-v1/…`) which won't resolve on a non-Lovable host |

What *does* exist is a solid, focused single-user sticky board. Everything in the spec beyond
that is new work — which is expected; the audit's job is to sequence it safely.

## D. Existing database schema

Source of truth: `drizzle/migrations/0000_create_storyboard.sql` + generated `src/integrations/supabase/types.ts`.

**`public.notes`** — `id` bigint identity PK · `user_id` uuid NOT NULL · `client_key` text NOT NULL
· `x`,`y` int (default 60/70) · `w` int (232) · `align`/`valign` text · `color` text (`#fff3a6`)
· `text` text · `date` date · `date_show` bool · `locked` bool · `image_media_id` /
`drawing_media_id` / `audio_media_id` bigint → `media(id)` ON DELETE SET NULL · `deleted` bool
(soft delete) · `updated_at` timestamptz · **UNIQUE(`user_id`,`client_key`)**

**`public.media`** — `id` bigint identity PK · `user_id` uuid · `kind` text · `filename` text ·
`mime` text · `size_bytes` bigint · `storage_path` text UNIQUE · `created_at` timestamptz

**Security/indexes (good baseline):** RLS enabled on both tables with owner policies
(`user_id = auth.uid()`); storage.objects policy restricts bucket `storyboard-media` to the
owner's first path folder; indexes on `(user_id,id)` and each media FK. Grants: authenticated
CRUD, service_role all.

**Gaps vs spec §5.3:** no `workspace_id`, `board_id`, titles, tags/categories, task/event/link/
AI/conversation/activity/version tables; media is tied to notes through three single-purpose
FK columns (no general attachments join). Also: the Drizzle snapshot JSON is empty (`"tables": {}`)
while the SQL creates tables, and `drizzle/schema.ts` is blank — **drift risk** if anyone runs
drizzle-kit against this. Per `AGENTS.md`, schema changes are Lovable-managed ("do not add or
edit `drizzle/` by hand") — Phase 1 must resolve this workflow (§I/L).

## E. Authentication & privacy assessment

**How it works today.** Supabase Auth with a **hard-coded fixed account**
(`theonestedev@gmail.com` in `storyboard-api.server.ts` and in the client login handler).
The keypad submits only the password; login/signup reject any other email (403). Password
reset emails always go to the fixed address; changing the password requires a genuine
*recovery* link (`redirectType === 'recovery'` check) and enforces **12–72 numeric digits**.
Sessions are `@supabase/ssr` cookies (httpOnly; sameSite `lax` on http, `none`+`Secure`+
`partitioned` on https). Non-GET API calls require a matching `Origin`. After every board
endpoint, the server re-checks the session user **is** the fixed account.

**Strengths:** defence-in-depth (RLS + server owner checks + `ownedMediaIds` before a note may
reference media), signed 60-second media URLs (files are never public), body-size caps,
generic error messages, weak-password guidance, sign-out after password change, solid test
coverage of these boundaries (17 fixed-account tests).

**Findings:**

1. **No app-level rate limiting** on login/reset/upload — relies entirely on Supabase defaults (unverifiable from this clone).
2. **No MFA, export, account deletion, or session management UI** (Spec §3.3/§12).
3. **`.env` is not in `.gitignore`** and there is no `.env.example` — a real secret-commit risk the moment anyone creates a local `.env`. (Fix is one line; Phase 1.)
4. Notes are stored as plaintext in Postgres (normal for this class of app; "encryption" = platform TLS/at-rest). No E2E encryption — acceptable for v1, must be a conscious decision.
5. The fixed-email model matches Spec §3.1 (private single-user) but hard-codes identity in client JS — future multi-user (§3.2) needs this extracted to config + workspace scoping.
6. Env hardening already present: the server strips `Authorization: Bearer <publishable-key>`
   and re-sends as `apikey` — publishable keys never reach the client as bearer tokens.

## F. Synchronization assessment

Flow: login → `loadBoard()` (GET full list) → edits debounce 900 ms → `syncNow()` uploads any
new data-URL media via signed URLs, then POSTs the **entire** board; the server upserts every
note (unconditional `updated_at = now()`), soft-deletes listed keys, and returns the full list;
the client adopts it, preserving notes created mid-flight (revision counter). Status text shows
● Connecting / Syncing / Synced ✓ / Sync failed.

**Findings (the most important section for Phase 1):**

1. **`saveLocal()` is an intentional no-op** — *"Edits stay in memory until saved to private
   Cloud storage."* Reload/close within the debounce window, or while offline, **loses edits**.
   There is no offline queue, no retry/backoff (manual "Sync now" only), and no persistent
   Saving/Offline/Conflict states (Spec §5.4).
2. **No conflict detection.** No per-note version/ETag/`updated_at` comparison — two tabs or
   devices syncing whole-board payloads are last-sync-wins and can silently resurrect/overwrite.
3. **Silent caps:** server takes `notes.slice(0, 1000)` and text truncated to 20,000 chars —
   beyond that, data would be dropped without a client warning.
4. Legacy "Sync settings" path (external server URL + token) still exists in the UI/markup —
   dead weight for the hosted app and a confusion risk; recommend hiding/removing in Phase 1
   (with approval, since `connect()` is still wired).

## G. Desktop & mobile UI assessment

**Desktop (verified by screenshot):** navy header (`#22303f`) with Add sticky / Add image /
Sync now / Sync settings; corkboard canvas with dotted grid texture; pastel stickies with tape
detail, drag handle, 🎨/🔒/✕ controls, footer tools on the selected note. This *is* the hybrid
identity foundation the spec wants to keep — but there is no app shell around it yet (no
sidebar, nav, dashboard, right panel, bottom canvas controls).

**Mobile (390×844 screenshot):** viewport meta + flex-wrap header "works", touch drag and
pinch-zoom are implemented, but the header wraps to **4 rows (~25% of screen height)**, there
are no media queries anywhere in the board CSS, no mobile nav/quick-capture/bottom bar, and
the settings panel is a full-width inline block. Spec §2.2 explicitly wants a designed mobile
experience, not a shrunk desktop.

**Design system:** `styles.css` has proper Tailwind v4 light/dark tokens (shadcn slate) and a
`.dark` theme — but **nothing toggles `.dark`**, and the board markup uses its own palette
(`PALETTE` in JS) disconnected from those tokens. Unifying tokens is Phase 1 work, not new deps.

**Accessibility:** some `aria-label`s on icon buttons; Escape deselects; but drag/resize are
pointer-only (no keyboard alternative), no shortcut help, focus styles are browser defaults.
WCAG 2.2 AA will need deliberate work (Spec §2.3), especially sticky text contrast on yellow
(`#fff3a6` with `#233140` text is fine) and touch target sizes on mobile.

## H. Performance & security findings (prioritised)

| # | Severity | Finding |
|---|---|---|
| H1 | **High** | Unsynced edits live only in memory; reload loses them (§F1) |
| H2 | **High** | Whole-board sync with no version check → silent cross-device overwrite (§F2) |
| H3 | **High** | No `.env.example`; `.env` not gitignored → secret-leak risk + every fresh clone (like this audit) can't log in (`/api/me` 500) |
| H4 | Medium | Node floor undocumented (needs ≥22.18 for lint, ≥22.12 for deps); no `.nvmrc`/`engines` |
| H5 | Medium | 605 kB client chunk; 46 unused shadcn components + heavy unused deps (recharts, embla…) inflate install/audit surface |
| H6 | Medium | No pagination/virtualization/thumbnails: full list fetch + full DOM render; every image load goes through a signed-URL redirect with no cache headers; data-URLs held in memory |
| H7 | Medium | ESLint/Prettier drift: 1,411 formatting errors; two lint systems (oxlint script vs eslint config) — pick one source of truth |
| H8 | Medium | Lovable coupling: manifest icons via `/__l5e/` proxy, `AGENTS.md` forbids hand-editing `drizzle/`, secrets injected by Lovable — portability decision needed (§N) |
| H9 | Low | `npm audit`: 2 high + 4 moderate, all dev-side (`jsdom`, `parse5`, `esbuild` via drizzle-kit); fixes available |
| H10 | Low | Drizzle snapshot/schema drift (§D); response security headers beyond asset caching unverified at the edge |
| H11 | Low | Board script re-appended on React remount; global listeners (selection/media) could duplicate under HMR/remount — verify in Phase 1 |

## I. Recommended architecture (existing-stack-first, per Spec §5.1)

**Keep the stack.** React 19 + TanStack Start + Supabase (Postgres/Auth/Storage) +
Nitro/Cloudflare is a sound fit for every spec module. No rewrite. Evolution path:

1. **React app shell around the preserved board** (respecting `AGENTS.md`): top nav, collapsible
   left sidebar (boards/search/dashboard), contextual right panel, bottom canvas controls —
   built from the already-present shadcn/Tailwind system, with a token bridge mapping the
   sticky palette + navy into `styles.css` so light/dark themes are real.
2. **Service layer:** small typed modules over the existing APIs (`boards`, `notes`, `tasks`,
   `search`, `media`, later `ai`) so UI never calls Supabase directly; TanStack Query finally
   used for dashboard/search caching.
3. **Data evolution (additive):** `workspaces` (one default personal workspace, backfilled),
   `boards`, `notes.board_id` (nullable → backfill → required), `notes.title/pinned/favourite/
   version`, `tags` + `note_tags`, `categories`, `tasks` (1:1 with note, `UNIQUE(note_id)`),
   `events`, `note_links` (Phase 3), generalized `attachments` join (Phase 3, keeping the three
   legacy media FKs readable), `ai_conversations/messages` (Phase 4). Keep `user_id` during
   transition; RLS gains `workspace_id` scoping without dropping user policies initially.
4. **Sync hardening before new features:** real `saveLocal` (IndexedDB/localStorage pending
   queue), status machine (Saving/Saved/Offline/Conflict/Failed), per-note `version`
   optimistic check, retry with backoff. This directly closes H1/H2.
5. **Search:** Postgres full-text (`tsvector` + GIN) server-side from Phase 1 (cheap at this
   scale), client-side instant filter over the loaded board as the offline subset.
6. **AI (Phase 4):** provider-independent server service, env-held keys, permission-scoped
   retrieval, citations to note IDs, confirmation gate for any mutation — exactly as spec'd.

## J. Phase-by-phase implementation plan (revised after audit)

The spec's 12-week estimate assumed more unknowns; the codebase is small and the hard parts
(auth/RLS/storage/sync) already exist. Revised, solo-dev-equivalent ranges:

| Phase | Scope | Estimate |
|---|---|---|
| 0 | This audit | ✅ Done |
| 1 | Core experience: foundations (`.nvmrc`, `.env.example`, gitignore, lockfile, CI), app shell + design tokens, Dashboard v1 (greeting, recent notes, quick capture), board hardening (persistence, sync states, duplicate/pin/favourite, trash/restore), instant search + tags + minimal tasks (status/priority/due on notes), responsive/mobile nav | **2–3 weeks** |
| 2 | Personal organization: multiple boards/workspaces/folders, all views (kanban/grid/list/calendar/timeline), full tasks + calendar + reminders | 3–4 weeks |
| 3 | Visual intelligence: connectors/knowledge graph, mind-map view, document attachments + OCR, image viewer/annotation | 3 weeks |
| 4 | AI assistant: provider layer, retrieval + citations, summaries/planning, confirmation-gated actions | 3 weeks |
| 5 | Security & reliability: export/backup/restore, version history, audit log, account deletion, rate limiting | 2 weeks |
| 6 | Mobile & production: PWA service worker/offline, a11y pass, performance (virtualization/thumbnails), deployment verification | 2 weeks |

## K. Files expected to change in Phase 1

| File / area | Change |
|---|---|
| `docs/phase-0-technical-audit.md` (this file) | Created in Phase 0 |
| `.nvmrc`, `package.json` (`engines`), `.env.example`, `.gitignore` (`.env*`), lockfile decision | Foundations — pin Node ≥22.18, document required env, stop secret risk |
| `.github/workflows/ci.yml` (new) | Run test + tsc + oxlint + build on PRs (none exists today) |
| `src/styles.css` | Map sticky palette/navy tokens; add `.dark` toggle wiring |
| `src/components/layout/*` (new), `src/routes/dashboard.tsx` (new), `src/routes/__root.tsx` | App shell: top nav, sidebar, right panel slot, bottom controls; dashboard route |
| `src/lib/storyboard-markup.html`, `public/storyboard.js` (+ modules) | Shell hooks, sync-status machine, pending-persistence, duplicate/pin/favourite, trash/restore UI, hide legacy connect panel (approval-gated) |
| `src/lib/storyboard.ts`, `src/lib/storyboard-api.server.ts`, `src/integrations/supabase/types.ts` | New note fields (title/pinned/favourite/version/board_id/tags/tasks-lite), trash/restore + search endpoints |
| `drizzle/migrations/0001_*.sql` (new, additive) | `workspaces`, `boards`, note columns, `tags`/`note_tags`, `tasks` — via Lovable workflow per `AGENTS.md` (§L) |
| `src/test/*` (new) | Sync-persistence, new-field normalization, API authz, trash/restore, dashboard/search units |
| `roadmap.md` | Append Phase 1 checklist on approval |

Explicitly **not** changing: existing note field semantics, canvas coordinates, media FK model,
fixed-account security boundaries, public API URLs.

## L. Migration & data-protection plan

1. **Backup first:** export the Supabase project (pg_dump / Lovable export) and snapshot row
   counts + media-link counts + a text hash sample before any migration.
2. **Additive only:** new tables + nullable columns with defaults; backfill `workspaces`/
   `boards` for the existing owner and set `notes.board_id`; **no drops, renames, or rewrites**
   of `notes`/`media`; soft-deleted rows and storage objects untouched.
3. **Workflow constraint:** `AGENTS.md` says schema changes go through Lovable ("Do not add or
   edit `drizzle/` by hand"). Phase 1 needs an explicit decision: (a) apply via Lovable editor/
   MCP, or (b) owner approves taking manual control of Drizzle migrations. Either way —
   **approval gate before anything touches the production project** (`gbayxbnwtkfwcageauzp`).
4. **Verify:** post-migration counts match pre-migration, every `*_media_id` still resolves,
   sample notes byte-identical; rollback = revert code (columns are harmless if left in place).
5. Test the migration on a staging clone with production-shaped sample data before production.

## M. Testing strategy

- **Keep what passes:** 34 existing tests (fixed-account security, normalization, note-state,
  selection, routing) must stay green every increment.
- **Add in Phase 1:** unit tests for new fields/persistence queue; API tests (other-account
  403s, trash/restore, search scoping); Playwright E2E with a stubbed/session-fixture Supabase
  (login lock → board load → add/drag/resize/delete → reload → notes survive; offline edit →
  reconnect syncs); responsive screenshots (desktop/tablet/390px); large-board fixture
  (500–1,000 notes) for render/sync timing.
- **Later phases:** calendar/task logic, AI citation/confirmation tests (mocked provider),
  backup→restore drill on staging, axe a11y checks, poor-network throttling tests.
- **Gate:** no phase is "done" on visuals alone — tests + build + preview smoke required
  (mirrors Spec Part 7/9). `npm run build` + `vite preview` verification per increment.

## N. Dependencies & risks

| Risk / dependency | Impact | Mitigation |
|---|---|---|
| **Hosting decision:** Lovable-managed (current) vs self-hosted Cloudflare+Supabase | Manifest icons, secrets injection, `drizzle/` workflow, and publish URL all differ | Decide before Phase 1 (§K decisions); recommended: stay Lovable for Phase 1 |
| **No Supabase env in this clone** | Cannot E2E-test real login/data here; `/api/me` 500s | Owner provides staging URL + publishable key + test account via env (never committed) |
| Bun vs npm lockfiles | `bun.lock` tracked; this audit's `npm install` created an untracked `package-lock.json` | Adopt Bun officially, delete/ignore the npm lockfile (approval-gated cleanup) |
| Node version floor (≥22.18) | Lint breaks on older Node (seen on 22.14); system Node 20 warns EBADENGINE | `.nvmrc` + `engines` in Phase 1 foundations |
| Vanilla-JS board inside React shell | Global listeners, `innerHTML` markup, 600-line `storyboard.js` | Preserve per `AGENTS.md`; extract modules incrementally, test each |
| Whole-board sync scaling | Payload caps (1,000 notes / 2 MB) silently truncate | Phase 1: warn + per-note version; Phase 2: delta sync/pagination |
| Numeric-password strength | 12 digits minimum entropy depends on randomness; no MFA | Keep recovery flow; Phase 5 adds optional stronger auth/MFA evaluation |

---

## Phase 1 — prepared and ready pending approval

**Proposed Phase 1 scope (2–3 weeks):** foundations (Node pin, `.env.example` + gitignore fix,
lockfile decision, CI) → app shell + design tokens → Dashboard v1 → board hardening
(persistence/sync states/trash-restore/duplicate/pin) → search + tags + minimal tasks →
responsive mobile navigation. All additive; no existing behaviour removed.

**Decisions needed from the owner before implementation:**

1. **Hosting:** stay on Lovable + current Supabase project for Phase 1? *(recommended)*
2. **Staging access:** provide staging Supabase URL + publishable key + test account password via environment (not committed) so login/sync can be tested for real?
3. **Schema workflow:** approve additive migrations (§I/L) via Lovable, or take manual Drizzle control?
4. **Lockfile:** standardize on Bun and remove the audit-generated `package-lock.json`?
5. **Scope confirm:** shell + dashboard + search/tags/minimal-tasks + sync hardening + mobile — proceed as above, or defer tasks to Phase 2?

**Development log**

- 2026-12-29 — Phase 0 audit executed: full code/schema inventory, tests/tsc/oxlint/build
  verified, desktop + mobile UI captured. Report written to this file. No source, schema, or
  data modified. `package-lock.json` (untracked) was created by the audit's `npm install`;
  decision #4 covers its cleanup. Awaiting owner approval on decisions 1–5.

- 2026-12-29 — **Owner decisions recorded:** stay on Lovable · Lovable-managed schema
  workflow · owner will provide staging env · full Phase 1 scope. **Phase 1 Increment 1
  implemented:** foundations (`.nvmrc`, `engines`, `.env.example`, `.env*` gitignore fix,
  CI workflow, Bun lockfile canonicalized), app shell, and `/dashboard` Command Center
  using only existing API fields (quick capture posts a real single-note sync; search is
  client-side over loaded notes). Verified: 41/41 tests, `tsc` clean, oxlint clean on new
  files, production build passes, board lock screen regression-checked by screenshot.
  Schema-dependent wiring (tags/tasks/title/pin/version) awaits the owner applying
  `docs/phase-1-schema-proposal.md` in Lovable and dropping a staging `.env` (gitignored).

- 2026-12-29 — **Phase 1 Increment 2 implemented (schema-independent slice):** durable
  pending sync (`storyboard-sync-state.js`: per-user scoped localStorage snapshot,
  merge pending-over-server on load, offline restore, clear only after successful sync;
  browser-verified add → reload before sync → note merged → sync → pending cleared),
  trash/restore (`GET /api/trash` + `storyboard-trash.js` over existing `deleted` flag),
  duplicate sticky (`duplicateFields` + ⧉ button), board responsive CSS (`@media
  max-width:640px`, 16px inputs, compact chrome), online/offline listeners with
  auto-resync. Refactor to respect the 600-line file lint: extracted
  `storyboard-trash.js`, `storyboard-settings.js`, and pending/uploader/online-status
  factories in `storyboard-sync-state.js` (`storyboard.js` now 593 lines). Verified:
  57/57 tests (10 files), `tsc` clean, oxlint 0/0 on changed files, production build
  passes, `/` + `/dashboard` HTTP 200 locally; `/api/trash` returns 500 locally only
  because no Supabase env is present in this sandbox (expected). Still blocked on owner:
  apply `docs/phase-1-schema-proposal.md` in Lovable, regenerate types, supply staging
  `.env` — then wire title/pin/favourite/version/board/tags/tasks and run real-login E2E.
  Whole-board sync still lacks per-note version/conflict handling (needs schema field).

- 2026-12-29 — **Phase 1 Increment 3 implemented (owner mockup chrome):** board page
  restyled to the mockup — gradient navy header with Add Sticky/Image, disabled
  Add Task (schema-gated), Sync Now, Settings, real JSON Export, Trash, live
  auto-save status; toolbar with Freeform (default) / Grid / List live views over
  the same note records (card/row click scrolls to the sticky), Kanban/Calendar/
  Timeline/Mind Map disabled with phase tooltips; Ctrl+K search + All/Images
  filter pills over loaded notes; bottom bar with view select, zoom −/+ (new
  `zoomTo` on the zoom module), four persisted board backgrounds, Private chip;
  right rail with live Quick Stats (Notes/Images real, Tasks —) and clearly
  labelled AI Assistant (Phase 4) / Upcoming Events (Phase 2) placeholders — no
  fake boards, events, AI answers, sharing, or invites (Master Spec: private
  V1, AI in Phase 4 with cited sources). New pure helpers + initializer in
  `public/storyboard-chrome.js` (+5 tests); `storyboard.js` only +3 wiring lines
  (596 lines, under the 600 limit); `index.tsx` wrapper gained `.board-page`
  flex chain so the bottom bar anchors to the viewport. Verified: 62/62 tests,
  oxlint 0/0 on changed files, production build passes, mocked-API browser flow
  (views, Ctrl+K search, Images filter, ocean bg, 120% zoom, export download,
  mobile rail hidden) with screenshots `storyboard-phase1c-*.png`. Still blocked
  on owner schema/env for title/pin/favourite/version/board/tags/tasks + real E2E.

- 2026-12-29 — **Bigogwe background photos added (owner request):** seven real
  Bigogwe, Nyabihu District photos are now selectable board backgrounds
  (swatches in the bottom bar, choice persisted): RwandaTrip sky-over-hills
  (default), Ibere rya Bigogwe three Inyambo resting, herder + dairy cows on
  the hills, Inyambo horns, herder with Inyambo cattle, Gorilla Expeditions
  cultural scene, and Rwanda Govt Flickr Inyambo portrait — alongside the
  existing Cork/Midnight/Ocean/Paper (11 swatches total). Assets live in
  `public/images/bigogwe*.jpg` (27 KB–522 KB); browser-verified switching +
  persistence across reload, screenshots `storyboard-bg-herder.png` /
  `storyboard-bg-inyambo.png`. Note: the canvas is 2600×1500, so photo
  subjects centre-frame appear on pan/zoom-out; sky/hills shots fill the
  initial view.

- 2026-12-29 — **Phase 1 Increment 4 implemented (JMail structure):** owner asked to
  learn jmail.world's structure and match it. JMail is a Gmail-layout client
  (top pill search, Compose-pill sidebar with counted sections, AI Overview
  banner, select/refresh/random toolbar with filter chips + pagination,
  Primary/Promotions tabs, dense rows, thread reading view, floating app dock).
  Story-Board's `/dashboard` was rebuilt in exactly that structure with fresh
  code and real data: shell (`app-shell.tsx`) gained the pill search (Ctrl+K),
  New sticky compose pill, counted filter nav, disabled Labels (Important/
  Tasks, schema-gated), apps menu, avatar initial, and floating dock; the
  dashboard gained the Overview banner (live counts), toolbar (select-all,
  refresh, Random sticky, media/sort selects, bulk soft-delete via existing
  `deleted` keys API, 25/page pagination), All/With-images tabs, Gmail rows
  (`sticky-views.tsx` StickyRow), reading view (Duplicate via API, Delete to
  trash, media playback), and Gmail-style compose card (colour choice +
  quick-capture API). Row/reading/compose components extracted to
  `src/components/dashboard/sticky-views.tsx` to respect the 600-line limit.
  Verified: tsc clean, oxlint 0/0, 62/62 tests, production build passes,
  mocked-API browser flow (rows, reading, tabs, search, compose POST, mobile
  sidebar hidden + bottom nav) — screenshots `storyboard-jmail-*.png`,
  reference capture `jmail-reference.png` kept outside the repo. Board route
  unchanged (Increment 3 chrome). Schema/env blockers unchanged.

- 2026-12-29 — **Batch A–E + text-edit undo completed (non-schema remainder):** text-convention
  tasks (☐/☑, `[ ]`/`[x]`), 📅 due dates, #hashtag labels/filter, Upcoming rail + dashboard
  banner, Kanban/Calendar/Timeline/Mind Map board views, Add Task, starter templates, backup
  JSON import, Ctrl+Z delete undo, dashboard Tasks filter + per-task toggle POST, owner-scoped
  `GET /api/search` (LIKE-escaped, 200-char cap), `/sw.js` shell cache (bypasses `/api/`), and
  the ESLint consolidation. Text-edit undo uses a snapshot-diff tracker
  (`createUndoTracker` in `public/storyboard-text-tools.js`, wired in
  `public/storyboard-chrome.js`): typing is compared against the last rendered snapshot,
  Ctrl+Z reverts the previous text (while focused or after a sync re-render) without
  creating a redo loop, and delete-undo remains in the same stack. Verified: 82/82 tests
  (12 files), `tsc` clean (run with the preview stopped — the sandbox OOMs `tsc` alongside
  Vite), oxlint 0/0 on 106 files, ESLint 0 errors (6 pre-existing fast-refresh warnings in
  shadcn UI files), production build passes; mocked-API Playwright checks covered the new
  board views, templates/Add Task, backup import, active service worker, dashboard Tasks
  toggle + #work label, focused/post-sync text undo and delete undo, with no page errors.
  Local preview restarted on port 8080 (`/` and `/dashboard` HTTP 200). Still blocked on the
  owner: apply `docs/phase-1-schema-proposal.md` in Lovable, regenerate types, supply the
  staging `.env`. (Update: the commit was pushed to GitHub over SSH with a sandbox keypair the owner added to the account; the first CI run started on push — its final conclusion is tracked on the repo Actions page.)
