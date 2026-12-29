import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Dices,
  Image as ImageIcon,
  Inbox,
  Lock,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";

import { AppShell, type ShellFilter } from "@/components/layout/app-shell";
import { ComposeCard, ReadingView, StickyRow } from "@/components/dashboard/sticky-views";
import { ContactsView, FilesView, WatchView } from "@/components/dashboard/google-app-views";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  STICKY_PALETTE,
  buildQuickCaptureNote,
  extractHashtags,
  greetingForHour,
  isMediaFilter,
  isNoteArray,
  isSortMode,
  localDateString,
  noteHasAudio,
  noteHasDrawing,
  noteHasImage,
  noteTitle,
  noteToPayload,
  parseAppView,
  parseTaskNote,
  type MediaFilter,
  type SortMode,
  recordField,
  searchNotes,
  summarizeNotes,
  toggleTaskText,
  upcomingTaskNotes,
  type BoardNoteLike,
  type DashboardAppView,
} from "@/lib/dashboard";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Scylla" },
      {
        name: "description",
        content: "Your private Scylla command center: recent stickies, quick capture and search.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Dashboard,
});

type LoadStatus = "loading" | "ready" | "signed-out" | "unconfigured" | "error";
type Tab = "all" | "images";

function initialSearchParam(name: string): string | null {
  try {
    return typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

const PAGE_SIZE = 25;
function Dashboard() {
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [notes, setNotes] = useState<BoardNoteLike[]>([]);
  const [email, setEmail] = useState<string | null>(null);
  const [trashCount, setTrashCount] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>(() => (initialSearchParam("tab") === "images" ? "images" : "all"));
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>(() => {
    const value = initialSearchParam("filter");
    return value && isMediaFilter(value) ? value : "all";
  });
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [page, setPage] = useState(0);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [readingKey, setReadingKey] = useState<string | null>(null);
  const [bannerOpen, setBannerOpen] = useState(true);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeText, setComposeText] = useState("");
  const [composeColor, setComposeColor] = useState<string>(STICKY_PALETTE[0]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dateParts, setDateParts] = useState<{ today: string; greeting: string } | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [appView, setAppView] = useState<DashboardAppView | null>(() => parseAppView(initialSearchParam("view")));

  useEffect(() => {
    const now = new Date();
    setDateParts({
      today: new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(now),
      greeting: greetingForHour(now.getHours()),
    });
    let cancelled = false;

    async function load() {
      try {
        // Fire all three reads concurrently: each endpoint re-checks the
        // session server-side, so there is no ordering dependency. (Was:
        // me -> board -> trash strictly sequential = 3 serial auth
        // round-trips before first paint.)
        const trashPromise = (async () => {
          try {
            const trash = await fetch("/api/trash", { credentials: "include" });
            if (cancelled || !trash.ok) return;
            const trashBody: unknown = await trash.json();
            const trashNotes = recordField(trashBody, "notes");
            if (!cancelled && isNoteArray(trashNotes)) setTrashCount(trashNotes.length);
          } catch {
            /* trash count is decorative — ignore failures */
          }
        })();
        const [me, board] = await Promise.all([
          fetch("/api/me", { credentials: "include" }),
          fetch("/api/storyboard", { credentials: "include" }),
        ]);
        if (cancelled) return;
        if (me.status === 500 || board.status === 500) {
          setStatus("unconfigured");
          return;
        }
        if (!me.ok || !board.ok) {
          setStatus("signed-out");
          return;
        }
        const meBody: unknown = await me.json();
        const userEmail = recordField(recordField(meBody, "user"), "email");
        if (typeof userEmail === "string") setEmail(userEmail);
        const boardBody: unknown = await board.json();
        const serverNotes = recordField(boardBody, "notes");
        setNotes(isNoteArray(serverNotes) ? serverNotes : []);
        setStatus("ready");
        void trashPromise;
      } catch {
        if (!cancelled) setStatus("error");
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  async function postBoard(body: { notes: unknown[]; deleted: string[] }): Promise<boolean> {
    try {
      const response = await fetch("/api/storyboard", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) return false;
      const saved = recordField(payload, "notes");
      if (isNoteArray(saved)) setNotes(saved);
      return true;
    } catch {
      return false;
    }
  }

  async function submitCompose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = composeText.trim();
    if (!text || busy || status !== "ready") return;
    setBusy(true);
    setNotice(null);
    const note = {
      ...buildQuickCaptureNote({
        text,
        existingCount: notes.length,
        clientKey: `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`,
      }),
      color: composeColor,
    };
    const ok = await postBoard({ notes: [note], deleted: [] });
    setBusy(false);
    if (ok) {
      setComposeText("");
      setComposeOpen(false);
      setNotice("Saved to your board. It will appear on the visual board.");
    } else {
      setNotice("Could not save the sticky. Try again from the board.");
    }
  }

  async function deleteNotes(keys: string[]) {
    if (!keys.length || busy) return;
    setBusy(true);
    const ok = await postBoard({ notes: [], deleted: keys });
    setBusy(false);
    if (ok) {
      setSelectedKeys((prev) => prev.filter((k) => !keys.includes(k)));
      setReadingKey((prev) => (prev && keys.includes(prev) ? null : prev));
      setNotice(keys.length === 1 ? "Moved to trash. Restore it from the board's Trash." : `Moved ${keys.length} stickies to trash.`);
    } else {
      setNotice("Could not delete. Try again from the board.");
    }
  }

  async function duplicateNote(note: BoardNoteLike) {
    if (busy) return;
    setBusy(true);
    const base = noteToPayload(note, `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`);
    const copy = {
      ...base,
      x: base.x + 24,
      y: base.y + 24,
      image_media_id: note.image_media_id ?? null,
    };
    const ok = await postBoard({ notes: [copy], deleted: [] });
    setBusy(false);
    setNotice(ok ? "Duplicated — the copy is saved to your board." : "Could not duplicate. Try again from the board.");
  }

  async function toggleTask(note: BoardNoteLike) {
    if (busy) return;
    setBusy(true);
    const updated = { ...noteToPayload(note, note.client_key), text: toggleTaskText(note.text ?? "") };
    const ok = await postBoard({ notes: [updated], deleted: [] });
    setBusy(false);
    setNotice(ok ? "Task updated." : "Could not update the task. Try again from the board.");
  }

  const summary = summarizeNotes(notes);
  const activeFilter: ShellFilter = tab === "images" ? "images" : mediaFilter;

  function applyShellFilter(filter: ShellFilter) {
    setReadingKey(null);
    setPage(0);
    if (filter === "images") {
      setTab("images");
      setMediaFilter("all");
    } else if (filter === "all") {
      setTab("all");
      setMediaFilter("all");
    } else {
      setTab("all");
      setMediaFilter(filter);
    }
  }

  const searched = query.trim() ? searchNotes(notes, query) : notes;
  const filtered = searched.filter((note) => {
    if (tab === "images" && !noteHasImage(note)) return false;
    if (mediaFilter === "drawings" && !noteHasDrawing(note)) return false;
    if (mediaFilter === "audio" && !noteHasAudio(note)) return false;
    if (mediaFilter === "locked" && !note.locked) return false;
    if (mediaFilter === "tasks" && !parseTaskNote(note)) return false;
    return true;
  });
  const sorted = filtered.toSorted((a, b) => {
    if (sortMode === "oldest") return (a.z ?? 0) - (b.z ?? 0);
    if (sortMode === "title") return noteTitle(a).localeCompare(noteTitle(b));
    return (b.z ?? 0) - (a.z ?? 0);
  });
  function openRandomSticky() {
    const pool = filtered.length ? filtered : notes;
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) setReadingKey(pick.client_key);
  }

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = sorted.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const rangeFrom = sorted.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const rangeTo = Math.min(sorted.length, safePage * PAGE_SIZE + PAGE_SIZE);

  const reading = readingKey ? (notes.find((n) => n.client_key === readingKey) ?? null) : null;

  const allPageSelected = pageItems.length > 0 && pageItems.every((n) => selectedKeys.includes(n.client_key));
  function togglePageSelection() {
    setSelectedKeys((prev) => {
      const pageKeys = pageItems.map((n) => n.client_key);
      if (allPageSelected) return prev.filter((k) => !pageKeys.includes(k));
      return [...prev, ...pageKeys.filter((k) => !prev.includes(k))];
    });
  }
  function toggleKey(key: string) {
    setSelectedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  const namePart = email ? email.split("@")[0] : null;
  const hashtags = extractHashtags(notes);
  const taskCount = notes.filter((n) => parseTaskNote(n)).length;
  const upcoming = upcomingTaskNotes(notes, localDateString(), 14);

  return (
    <AppShell
      active="dashboard"
      activeFilter={activeFilter}
      searchValue={query}
      onSearchChange={(value) => {
        setQuery(value);
        setPage(0);
        setReadingKey(null);
      }}
      onCompose={() => setComposeOpen(true)}
      onFilter={applyShellFilter}
      noteCount={status === "ready" ? summary.total : undefined}
      imageCount={summary.withImage}
      taskCount={taskCount}
      hashtags={hashtags}
      onTag={(tag) => {
        setQuery(tag);
        setPage(0);
        setReadingKey(null);
      }}
      trashCount={trashCount}
      userLabel={email}
    >
      <div className="px-3 py-4 sm:px-5">
        {status === "loading" && (
          <Card>
            <CardContent className="py-8 text-sm text-muted-foreground">Loading your private board…</CardContent>
          </Card>
        )}

        {status === "unconfigured" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="size-5" aria-hidden="true" /> Server not configured here
              </CardTitle>
              <CardDescription>
                This environment has no Supabase variables yet, so the board API returns 500. Locally, copy{" "}
                <code>.env.example</code> to <code>.env</code> with your staging values (now gitignored). On the
                published Lovable site, secrets are already set.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <a href="/board">
                  <Lock className="size-4" aria-hidden="true" /> Go to the keypad
                </a>
              </Button>
            </CardContent>
          </Card>
        )}

        {status === "signed-out" && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lock className="size-5" aria-hidden="true" /> Unlock your board first
              </CardTitle>
              <CardDescription>
                The Command Center reads your private stickies, so it needs the same keypad unlock as the board.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild>
                <a href="/board">Unlock on the keypad</a>
              </Button>
            </CardContent>
          </Card>
        )}

        {status === "error" && (
          <Card>
            <CardHeader>
              <CardTitle>Could not load your board</CardTitle>
              <CardDescription>The server could not be reached. Check the board, then return here.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <a href="/board">Open the board</a>
              </Button>
            </CardContent>
          </Card>
        )}

        {status === "ready" && reading && (
          <ReadingView
            note={reading}
            busy={busy}
            onBack={() => setReadingKey(null)}
            onDuplicate={() => void duplicateNote(reading)}
            onDelete={() => void deleteNotes([reading.client_key])}
            onToggleTask={(note) => void toggleTask(note)}
          />
        )}

        {status === "ready" && !reading && appView === "files" && (
          <FilesView notes={notes} onBack={() => setAppView(null)} onOpen={(note) => setReadingKey(note.client_key)} />
        )}

        {status === "ready" && !reading && appView === "watch" && (
          <WatchView notes={notes} onBack={() => setAppView(null)} onOpen={(note) => setReadingKey(note.client_key)} />
        )}

        {status === "ready" && !reading && appView === "contacts" && (
          <ContactsView
            notes={notes}
            onBack={() => setAppView(null)}
            onTag={(tag) => {
              setQuery(tag);
              setPage(0);
              setAppView(null);
            }}
          />
        )}

        {status === "ready" && !reading && !appView && (
          <>
            {/* Overview banner — JMail's AI Overview card, with real counts */}
            <section className="rounded-2xl bg-[#eef3fd] px-4 py-3.5 sm:px-5" aria-label="Board overview">
              <button
                type="button"
                onClick={() => setBannerOpen((open) => !open)}
                aria-expanded={bannerOpen}
                className="flex w-full items-center gap-2 text-left text-[15px] font-medium text-slate-800"
              >
                <Sparkles className="size-4.5 shrink-0 text-blue-600" aria-hidden="true" /> Overview
                <ChevronDown
                  className={cn("ml-auto size-5 shrink-0 text-slate-500 transition-transform", bannerOpen && "rotate-180")}
                  aria-hidden="true"
                />
              </button>
              {bannerOpen && (
                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                  {dateParts ? `${dateParts.greeting}${namePart ? `, ${namePart}` : ""}. ` : "Welcome. "}
                  You are looking at your private board — <strong>{summary.total}</strong>{" "}
                  {summary.total === 1 ? "sticky" : "stickies"} (
                  {summary.withImage} with images, {summary.withDrawing} drawings, {summary.withAudio} voice notes
                  {dateParts ? ` · ${dateParts.today}` : ""}).{" "}
                  <button
                    type="button"
                    onClick={openRandomSticky}
                    className="font-medium text-blue-700 hover:underline"
                  >
                    Open a random sticky
                  </button>{" "}
                  or search above.
                  {upcoming[0] && (
                    <>
                      {" "}Upcoming: <strong>{upcoming.length}</strong> open{" "}
                      {upcoming.length === 1 ? "task" : "tasks"} due — next: {noteTitle(upcoming[0].note)} (
                      {upcoming[0].due}).
                    </>
                  )}
                </p>
              )}
            </section>

            {/* Toolbar — JMail: select, refresh, random, chips, pagination */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 px-1 text-sm text-slate-600">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={togglePageSelection}
                  aria-label="Select all stickies on this page"
                  className="size-4 accent-blue-600"
                />
              </label>
              <button
                type="button"
                onClick={() => setRefreshTick((tick) => tick + 1)}
                title="Refresh from the server"
                aria-label="Refresh"
                className="rounded-full p-2 text-slate-700 hover:bg-slate-200/70"
              >
                <RefreshCw className="size-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={openRandomSticky}
                className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Dices className="size-4" aria-hidden="true" /> Random sticky
              </button>
              <select
                value={mediaFilter}
                onChange={(event) => {
                  if (isMediaFilter(event.target.value)) setMediaFilter(event.target.value);
                  setPage(0);
                }}
                aria-label="Filter by media type"
                className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
              >
                <option value="all">All media</option>
                <option value="drawings">Drawings</option>
                <option value="audio">Voice notes</option>
                <option value="locked">Locked only</option>
                <option value="tasks">Tasks (☐)</option>
              </select>
              <select
                value={sortMode}
                onChange={(event) => {
                  if (isSortMode(event.target.value)) setSortMode(event.target.value);
                  setPage(0);
                }}
                aria-label="Sort stickies"
                className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="title">Title A–Z</option>
              </select>
              {selectedKeys.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void deleteNotes(selectedKeys)}
                  className="inline-flex items-center gap-2 rounded-full bg-red-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                >
                  <Trash2 className="size-4" aria-hidden="true" /> Delete {selectedKeys.length}
                </button>
              )}
              <span className="ml-auto flex items-center gap-1 text-sm text-slate-600">
                {rangeFrom}–{rangeTo} of {sorted.length}
                <button type="button" disabled={safePage === 0} onClick={() => setPage(0)} aria-label="First page" className="rounded-full p-1.5 hover:bg-slate-200/70 disabled:opacity-40">
                  <ChevronsLeft className="size-4.5" aria-hidden="true" />
                </button>
                <button type="button" disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} aria-label="Previous page" className="rounded-full p-1.5 hover:bg-slate-200/70 disabled:opacity-40">
                  <ChevronLeft className="size-4.5" aria-hidden="true" />
                </button>
                <button type="button" disabled={safePage >= totalPages - 1} onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} aria-label="Next page" className="rounded-full p-1.5 hover:bg-slate-200/70 disabled:opacity-40">
                  <ChevronRight className="size-4.5" aria-hidden="true" />
                </button>
                <button type="button" disabled={safePage >= totalPages - 1} onClick={() => setPage(totalPages - 1)} aria-label="Last page" className="rounded-full p-1.5 hover:bg-slate-200/70 disabled:opacity-40">
                  <ChevronsRight className="size-4.5" aria-hidden="true" />
                </button>
              </span>
            </div>

            {/* Category tabs — JMail Primary/Promotions analog */}
            <div className="mt-1 flex gap-6 border-b border-slate-200 px-1" role="tablist" aria-label="Sticky categories">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "all"}
                onClick={() => {
                  setTab("all");
                  setPage(0);
                }}
                className={cn(
                  "-mb-px flex items-center gap-2 border-b-[3px] px-1 pb-2.5 pt-3 text-sm font-medium",
                  tab === "all" ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900",
                )}
              >
                <Inbox className="size-4.5" aria-hidden="true" /> All stickies
                <span className="text-xs font-normal text-slate-400">{summary.total} on your board</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "images"}
                onClick={() => {
                  setTab("images");
                  setPage(0);
                }}
                className={cn(
                  "-mb-px flex items-center gap-2 border-b-[3px] px-1 pb-2.5 pt-3 text-sm font-medium",
                  tab === "images" ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900",
                )}
              >
                <ImageIcon className="size-4.5" aria-hidden="true" /> With images
                <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {summary.withImage}
                </span>
              </button>
            </div>

            {notice && (
              <p role="status" className="mt-3 text-sm text-slate-600">
                {notice}
              </p>
            )}

            {/* Message rows */}
            <div className="mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {pageItems.length === 0 && (
                <p className="px-5 py-10 text-center text-sm text-slate-500">
                  {notes.length === 0 ? (
                    <>
                      No stickies yet — press <strong>New sticky</strong> or{" "}
                      <a href="/board" className="font-medium text-blue-700 hover:underline">add one on the board</a>.
                    </>
                  ) : (
                    "No stickies match. Clear the search or pick another filter."
                  )}
                </p>
              )}
              {pageItems.map((note) => (
                <StickyRow
                  key={note.client_key}
                  note={note}
                  selected={selectedKeys.includes(note.client_key)}
                  onToggle={() => toggleKey(note.client_key)}
                  onOpen={() => setReadingKey(note.client_key)}
                  onToggleTask={(n) => void toggleTask(n)}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {composeOpen && (
        <ComposeCard
          text={composeText}
          color={composeColor}
          busy={busy}
          notice={notice}
          onTextChange={setComposeText}
          onColorChange={setComposeColor}
          onClose={() => setComposeOpen(false)}
          onSubmit={(event) => void submitCompose(event)}
        />
      )}
    </AppShell>
  );
}
