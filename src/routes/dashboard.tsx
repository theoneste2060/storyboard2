import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Image as ImageIcon, Inbox } from "lucide-react";

import { AppShell, type ShellFilter } from "@/components/layout/app-shell";
import { ComposeCard, ReadingView, StickyRow } from "@/components/dashboard/sticky-views";
import { FilesView, MessagesView, PagesChipsRow, WatchView } from "@/components/dashboard/google-app-views";
import { ContactsView } from "@/components/dashboard/contacts-view";
import { JournalView } from "@/components/dashboard/journal-view";
import { FlashcardsView } from "@/components/dashboard/flashcards-view";
import { AccountView } from "@/components/dashboard/account-view";
import { AssistantView } from "@/components/dashboard/assistant-view";
import { InboxToolbar, OverviewBanner, StatusCards } from "@/components/dashboard/dashboard-sections";
import { TodayBrief } from "@/components/dashboard/today-brief";
import { useBoardPages } from "@/components/dashboard/use-board-pages";
import {
  deleteStickyKeys,
  duplicateSticky,
  saveContactToBoard,
  toggleNoteText,
  saveLinkToBoard,
  saveJournalEntry,
  saveVerseToBoard,
  saveNoteMediaText,
  saveNoteTitle,
  appendNoteAnnotation,
  assignTagToNote,
  removeTagFromNote,
  uploadFilesToBoard,
  uploadScyllaFile,
  uploadScreenshotsToBoard,
  type DashboardCreateDeps,
  promptNewPageName,
  promptNewPageFolder,
  promptRenamePage,
  promptEditPageFolder,
  promptRenameFolder,
  renameStickyFile,
  deleteStickyFile,
  readInitialUrlParams,
  spawnNextOccurrence,
  submitComposeSticky,
} from "@/lib/dashboard-create";
import { cn } from "@/lib/utils";
import {
  STICKY_PALETTE,
  filterNotesByPage,
  extractHashtags,
  greetingForHour,
  isArchivedNote,
  isImportantNote,
  isMediaFilter,
  isNoteArray,
  isSortMode,
  localDateString,
  noteHasAudio,
  noteHasDrawing,
  noteHasImage,
  noteTitle,
  pageNoteCounts,
  parseTaskNote,
  type BoardPage,
  type MediaFilter,
  type SortMode,
  recordField,
  searchNotes,
  summarizeNotes,
  tagCounts,
  toggleArchivedText,
  toggleImportantText,
  toggleTaskText,
  upcomingTaskNotes,
  type BoardNoteLike,
  type ContactInput,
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

const PAGE_SIZE = 25;
function Dashboard() {
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [notes, setNotes] = useState<BoardNoteLike[]>([]);
  const [email, setEmail] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [trashCount, setTrashCount] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  // URL params are applied in a mount effect (not initializers) so SSR and
  // the first client render match — no hydration mismatch on ?view=/?page=.
  const [tab, setTab] = useState<Tab>("all");
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>("all");
  const [importantOnly, setImportantOnly] = useState(false);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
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
  const [appView, setAppView] = useState<DashboardAppView | null>(null);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  useEffect(() => { const initial = readInitialUrlParams();
    if (initial.tab === "images") setTab("images");
    if (initial.filter && isMediaFilter(initial.filter)) setMediaFilter(initial.filter);
    setAppView(initial.appView);
    setActivePageId(initial.pageId);
    if (initial.sharedText) { setComposeText(initial.sharedText); setComposeOpen(true); }
  }, []);
  // Protect everything: signed-out visitors land on the login page (with a
  // post-login return path) instead of the dead-end status card.
  useEffect(() => {
    if (status !== "signed-out") return;
    const next = window.location.pathname + window.location.search;
    try {
      window.location.replace(`/login?next=${encodeURIComponent(next)}`);
    } catch {
      /* non-browser test environment */
    }
  }, [status]);
  const handleActivePageChange = useCallback((pageId: string | null) => {
    setActivePageId(pageId); setPage(0);
  }, []);
  const {
    pagesState,
    selectPage: selectBoardPage,
    syncActivePage,
    assignCreated,
    assignToPage,
    createFolder: createBoardFolder,
    setPageFolder: setBoardPageFolder,
    renamePage: renameBoardPage,
    deletePage: deleteBoardPage,
    renameFolder: renameBoardFolder,
    deleteFolder: deleteBoardFolder,
  } = useBoardPages(handleActivePageChange);
  const screenshotInputRef = useRef<HTMLInputElement>(null);
  const screenshotCaptionRef = useRef("Message screenshot");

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
        const userName = recordField(recordField(meBody, "user"), "display_name");
        if (typeof userName === "string" && userName.trim()) setDisplayName(userName.trim());
        const avatarId = recordField(recordField(meBody, "user"), "avatar_media_id");
        if (typeof avatarId === "number" && avatarId > 0) setAvatarUrl(`/api/media/${avatarId}`);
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
      const conflicts = recordField(payload, "conflicts");
      if (Array.isArray(conflicts) && conflicts.length > 0) {
        setNotice("Kept the newer saved version of a sticky edited elsewhere — your board now shows the latest.");
      }
      return true;
    } catch {
      return false;
    }
  }

  function createDeps(): DashboardCreateDeps {
    return {
      ready: status === "ready",
      existingCount: notes.length,
      postBoard,
      onCreated: assignCreated,
      upload: uploadScyllaFile,
    };
  }

  async function handleUploadFiles(files: File[]) {
    if (busy || status !== "ready")
      return;
    setBusy(true);
    setNotice(null);
    const { saved, failures } = await uploadFilesToBoard(files, createDeps());
    setBusy(false);
    setNotice(
      saved > 0
        ? failures.length
          ? `Added ${saved} file${saved === 1 ? "" : "s"} to Drive. Could not add: ${failures.join(", ")}`
          : `Added ${saved} file${saved === 1 ? "" : "s"} to your Drive.`
        : "Could not upload those files (25 MB max per file). Try again from Drive.",
    );
  }

  async function handleScreenshotUpload(files: File[], caption: string) {
    if (busy || status !== "ready")
      return;
    setBusy(true);
    setNotice(null);
    const saved = await uploadScreenshotsToBoard(files, caption, createDeps());
    setBusy(false);
    setNotice(saved > 0 ? "Screenshot saved to your messages." : "Could not save the screenshot. Try again.");
  }

  async function handleAddLink(url: string) {
    setBusy(true);
    const result = await saveLinkToBoard(url, createDeps());
    setBusy(false);
    setNotice(
      result === "saved"
        ? "Link saved to your YouTube page."
        : result === "invalid"
          ? "Paste a full link starting with https://"
          : "Could not save the link. Try again.",
    );
  }

  async function handleAddContact(input: ContactInput) {
    if (busy || status !== "ready") return;
    setBusy(true);
    setNotice(null);
    const saved = await saveContactToBoard(input, createDeps());
    setBusy(false);
    setNotice(saved ? `Contact \u201c${input.name.trim()}\u201d saved.` : "Could not save the contact. Try again.");
  }

  function createFolder(name: string, folder?: string) {
    createBoardFolder(name, folder);
    setNotice(folder ? `Page “${name}” created in folder “${folder}” — files you add now land in it.` : `Folder “${name}” created — files you add now land in it.`);
  }

  function askNewPage() {
    const name = promptNewPageName();
    if (!name) return;
    const folder = promptNewPageFolder();
    createFolder(name, folder || undefined);
  }

  /** Sidebar ✎: rename a page, then optionally move it to another folder. */
  function askRenamePage(page: BoardPage) {
    const name = promptRenamePage(page.name);
    if (!name) return;
    renameBoardPage(page.id, name);
    const folder = promptEditPageFolder(page.folder ?? "");
    if (folder !== null && folder !== (page.folder ?? "")) setBoardPageFolder(page.id, folder);
    setNotice(`Page renamed to “${name}”.`);
  }

  /** Sidebar 🗑: delete a page — its stickies move to Main (board rule). */
  function askDeletePage(page: BoardPage) {
    if (!window.confirm(`Delete page “${page.name}”? Its stickies move to Main.`)) return;
    deleteBoardPage(page.id);
    setNotice(`Page “${page.name}” deleted — its stickies moved to Main.`);
  }

  /** Sidebar folder ✎: rename the folder on every page inside it. */
  function askRenameFolder(folder: string) {
    const name = promptRenameFolder(folder);
    if (!name) return;
    renameBoardFolder(folder, name);
    setNotice(`Folder renamed to “${name}”.`);
  }

  /** Sidebar folder 🗑: delete the folder — pages stay, ungrouped. */
  function askDeleteFolder(folder: string) {
    if (!window.confirm(`Delete folder “${folder}”? Its pages stay, just ungrouped.`)) return;
    deleteBoardFolder(folder);
    setNotice(`Folder “${folder}” deleted — its pages are ungrouped.`);
  }

  async function renameFile(note: BoardNoteLike, name: string) {
    if (busy) return;
    await renameStickyFile({ postBoard, setBusy, setNotice }, note, name);
  }

  async function deleteFile(note: BoardNoteLike) {
    if (busy) return;
    const ok = await deleteStickyFile({ postBoard, setBusy, setNotice }, note);
    if (ok) {
      setSelectedKeys((prev) => prev.filter((k) => k !== note.client_key));
      setReadingKey((prev) => (prev === note.client_key ? null : prev));
    }
  }

  function askScreenshot() {
    const caption = window.prompt("Caption for this message screenshot:", "Message screenshot");
    if (caption === null)
      return;
    screenshotCaptionRef.current = caption.trim() || "Message screenshot";
    screenshotInputRef.current?.click();
  }

  async function submitCompose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = composeText.trim();
    if (!text || busy || status !== "ready") return;
    const ok = await submitComposeSticky(
      { ...createDeps(), setBusy, setNotice },
      text,
      composeColor,
    );
    if (ok) {
      setComposeText("");
      setComposeOpen(false);
    }
  }

  async function deleteNotes(keys: string[]) {
    if (!keys.length || busy) return;
    const ok = await deleteStickyKeys({ postBoard, setBusy, setNotice }, keys);
    if (ok) {
      setSelectedKeys((prev) => prev.filter((k) => !keys.includes(k)));
      setReadingKey((prev) => (prev && keys.includes(prev) ? null : prev));
    }
  }

  async function duplicateNote(note: BoardNoteLike) {
    if (busy) return;
    setBusy(true);
    const ok = await duplicateSticky({ postBoard }, note);
    setBusy(false);
    setNotice(ok ? "Duplicated \u2014 the copy is saved to your board." : "Could not duplicate. Try again from the board.");
  }

  async function toggleTask(note: BoardNoteLike) {
    if (busy) return;
    const wasDone = parseTaskNote(note)?.done ?? false;
    const ok = await toggleNoteText({ postBoard, setBusy, setNotice }, note, toggleTaskText, {
      done: "Task updated.", fail: "Could not update the task. Try again from the board." });
    if (ok && !wasDone) await spawnNextOccurrence({ ...createDeps(), setNotice }, note, localDateString(), assignToPage, pagesState.assignments);
  }

  async function toggleImportant(note: BoardNoteLike) {
    if (busy) return;
    const wasImportant = isImportantNote(note);
    await toggleNoteText({ postBoard, setBusy, setNotice }, note, toggleImportantText, {
      done: wasImportant ? "Removed from Important." : "Marked important \u2605 \u2014 find it under Library \u2192 Important.", fail: "Could not update. Try again from the board." });
  }

  const validActivePageId = activePageId && pagesState.pages.some((pg) => pg.id === activePageId) ? activePageId : null;
  const liveNotes = notes.filter((n) => !isArchivedNote(n));
  const visibleNotes = filterNotesByPage(archivedOnly ? notes : liveNotes, validActivePageId, pagesState);

  useEffect(() => {
    syncActivePage(validActivePageId);
  }, [validActivePageId, syncActivePage]);
  const summary = summarizeNotes(notes);
  const activeFilter: ShellFilter = archivedOnly ? "archived" : importantOnly ? "important" : tab === "images" ? "images" : mediaFilter;

  function applyShellFilter(filter: ShellFilter) {
    // Library clicks always land on the home list: without clearing the
    // current app view (Files/Journal/…) the click looks like it does
    // nothing, and a selected Label tag would silently intersect the filter.
    setAppView(null);
    setSelectedTag(null);
    setReadingKey(null);
    setPage(0);
    setImportantOnly(filter === "important");
    setArchivedOnly(filter === "archived");
    if (filter === "important" || filter === "archived") {
      setTab("all");
      setMediaFilter("all");
    } else if (filter === "images") {
      setTab("images");
      setMediaFilter("all");
    } else if (filter === "all") { setTab("all"); setMediaFilter("all"); } else {
      setTab("all");
      setMediaFilter(filter);
    }
  }

  const searched = query.trim() ? searchNotes(visibleNotes, query) : visibleNotes;
  const filtered = searched.filter((note) => {
    if (archivedOnly ? !isArchivedNote(note) : isArchivedNote(note)) return false;
    if (selectedTag && !(note.tags ?? []).includes(selectedTag)) return false;
    if (importantOnly && !isImportantNote(note)) return false;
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
    const pool = filtered.length ? filtered : liveNotes;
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

  const namePart = displayName || (email ? email.split("@")[0] : null);
  const hashtags = extractHashtags(liveNotes);
  const taskCount = liveNotes.filter((n) => parseTaskNote(n)).length;
  const importantCount = liveNotes.filter((n) => isImportantNote(n)).length;
  const pageCounts = pageNoteCounts(liveNotes, pagesState);
  const upcoming = upcomingTaskNotes(liveNotes, localDateString(), 14);

  return (
    <AppShell active="dashboard" activeFilter={activeFilter} activeAppView={appView}
      onQuickCapture={async (text, date) => busy || status !== "ready" ? false : submitComposeSticky({ ...createDeps(), setBusy, setNotice }, text, composeColor, date)}
      searchValue={query} onSearchChange={(value) => { setQuery(value); setPage(0); setReadingKey(null); }}
      onCompose={() => setComposeOpen(true)} onFilter={applyShellFilter}
      noteCount={status === "ready" ? summary.total : undefined} imageCount={summary.withImage} taskCount={taskCount}
      importantCount={importantCount} archivedCount={notes.length - liveNotes.length}
      hashtags={hashtags} tags={tagCounts(liveNotes)} activeTag={selectedTag} onSelectTag={(tag) => { setSelectedTag(tag); setPage(0); setAppView(null); }}
      pages={pagesState.pages} activePageId={validActivePageId} pageCounts={pageCounts} onSelectPage={selectBoardPage} onNewPage={askNewPage}
      onRenamePage={askRenamePage} onDeletePage={askDeletePage} onRenameFolder={askRenameFolder} onDeleteFolder={askDeleteFolder}
      onTag={(tag) => { setQuery(tag); setPage(0); setReadingKey(null); }} trashCount={trashCount} userLabel={displayName || email} avatarUrl={avatarUrl}>
      <div className="px-3 py-4 sm:px-5">
        <StatusCards status={status} />

        {status === "ready" && reading && (
          <ReadingView
            note={reading} busy={busy} onBack={() => setReadingKey(null)}
            onDuplicate={() => void duplicateNote(reading)} onDelete={() => void deleteNotes([reading.client_key])}
            onToggleTask={(note) => void toggleTask(note)}
            onToggleImportant={(note) => void toggleImportant(note)}
            onToggleArchived={(note) => void toggleNoteText({ postBoard, setBusy, setNotice }, note, toggleArchivedText, { done: isArchivedNote(note) ? "Restored to your board." : "Archived \u2014 find it under Library \u2192 Archived.", fail: "Could not update. Try again from the board." })}
            onSaveMediaText={(kind, value) => void saveNoteMediaText({ postBoard, setBusy, setNotice }, reading, kind, value)}
            onSaveTitle={(title) => void saveNoteTitle({ postBoard, setBusy, setNotice }, reading, title)}
            onAddAnnotation={(text) => void appendNoteAnnotation({ postBoard, setBusy, setNotice }, reading, text)}
            onAssignTag={(tag) => void assignTagToNote(reading.client_key, tag).then((ok) => { if (ok) setRefreshTick((t) => t + 1); else setNotice("Could not add that tag."); })}
            onRemoveTag={(tag) => void removeTagFromNote(reading.client_key, tag).then((ok) => { if (ok) setRefreshTick((t) => t + 1); else setNotice("Could not remove that tag."); })}
          />
        )}

        {status === "ready" && !reading && (
          <PagesChipsRow pages={pagesState.pages} activePageId={validActivePageId} onSelectPage={selectBoardPage} />
        )}

        {status === "ready" && !reading && appView && notice && (
          <p role="status" className="mb-3 text-sm text-slate-600">
            {notice}
          </p>
        )}

        {status === "ready" && !reading && appView === "messages" && (
          <MessagesView
            notes={sorted} selectedKeys={selectedKeys} onToggleKey={toggleKey}
            onOpen={(note) => setReadingKey(note.client_key)} onToggleTask={(note) => void toggleTask(note)}
            onAddNew={() => setComposeOpen(true)} onScreenshot={askScreenshot} busy={busy} onBack={() => setAppView(null)}
          />
        )}

        {status === "ready" && !reading && appView === "files" && (
          <FilesView
            notes={visibleNotes} pages={pagesState.pages} activePageId={validActivePageId} onSelectPage={selectBoardPage}
            onCreateFolder={createFolder} onUploadFiles={(files) => void handleUploadFiles(files)} uploading={busy}
            onBack={() => setAppView(null)} onOpen={(note) => setReadingKey(note.client_key)}
            onRenameFile={(note, name) => void renameFile(note, name)} onDeleteFile={(note) => void deleteFile(note)}
            onRenamePage={askRenamePage} onDeletePage={askDeletePage}
          />
        )}

        {status === "ready" && !reading && appView === "watch" && (
          <WatchView
            notes={visibleNotes} onBack={() => setAppView(null)} onOpen={(note) => setReadingKey(note.client_key)}
            onAddLink={(url) => void handleAddLink(url)} onUploadScreenshots={(files) => void handleScreenshotUpload(files, "Screenshot")} uploading={busy}
          />
        )}

        {status === "ready" && !reading && appView === "contacts" && (
          <ContactsView
            notes={visibleNotes} onBack={() => setAppView(null)}
            onTag={(tag) => { setQuery(tag); setPage(0); setAppView(null); }}
            onAddContact={(input) => void handleAddContact(input)} onDeleteContact={(key) => void deleteNotes([key])}
            onOpen={(note) => setReadingKey(note.client_key)} busy={busy}
          />
        )}

        {status === "ready" && !reading && appView === "journal" && (
          <JournalView
            notes={visibleNotes} today={localDateString()} busy={busy} onBack={() => setAppView(null)}
            onSaveEntry={(key, dateISO, body) => void saveJournalEntry({ ...createDeps(), setBusy, setNotice }, key ? notes.find((n) => n.client_key === key) ?? null : null, dateISO, body)}
          />
        )}

        {status === "ready" && !reading && appView === "flashcards" && (
          <FlashcardsView
            notes={visibleNotes} today={localDateString()} busy={busy} onBack={() => setAppView(null)}
            onAddVerse={(input) => void saveVerseToBoard(input, createDeps())}
          />
        )}

        {status === "ready" && !reading && appView === "account" && <AccountView email={email} onBack={() => setAppView(null)} onProfileChange={(name, url) => { setDisplayName(name.trim() || null); setAvatarUrl(url); }} />}
        {status === "ready" && !reading && appView === "assistant" && <AssistantView notes={notes} onBack={() => setAppView(null)} onOpenNote={(note) => { setAppView(null); setReadingKey(note.client_key); }} />}

        {status === "ready" && !reading && !appView && (
          <>
            <OverviewBanner bannerOpen={bannerOpen} onToggleBanner={() => setBannerOpen((open) => !open)} dateParts={dateParts} namePart={namePart} summary={summary} upcoming={upcoming} onRandom={openRandomSticky} />
            <TodayBrief notes={liveNotes} today={localDateString()} onOpen={(note) => setReadingKey(note.client_key)} />

            <InboxToolbar allPageSelected={allPageSelected} onTogglePageSelection={() => togglePageSelection()} onRefresh={() => setRefreshTick((tick) => tick + 1)} onRandom={openRandomSticky} onScreenshotAsk={askScreenshot} busy={busy}
              screenshotInputRef={screenshotInputRef} onScreenshotFiles={(files) => handleScreenshotUpload(files, screenshotCaptionRef.current)}
              mediaFilter={mediaFilter} onMediaFilter={(value) => { if (isMediaFilter(value)) setMediaFilter(value); setTab("all"); setArchivedOnly(false); setImportantOnly(false); setPage(0); }}
              sortMode={sortMode} onSortMode={(value) => { if (isSortMode(value)) setSortMode(value); setPage(0); }}
              selectedCount={selectedKeys.length} onDeleteSelected={() => void deleteNotes(selectedKeys)}
              rangeFrom={rangeFrom} rangeTo={rangeTo} sortedCount={sorted.length} safePage={safePage} totalPages={totalPages}
              onFirstPage={() => setPage(0)} onPrevPage={() => setPage((page) => Math.max(0, page - 1))}
              onNextPage={() => setPage((page) => Math.min(totalPages - 1, page + 1))} onLastPage={() => setPage(totalPages - 1)} />

            {/* Category tabs — JMail Primary/Promotions analog */}
            <div className="mt-1 flex gap-6 border-b border-slate-200 px-1" role="tablist" aria-label="Sticky categories">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "all"} onClick={() => { setTab("all"); setImportantOnly(false); setPage(0); }}
                className={cn("-mb-px flex items-center gap-2 border-b-[3px] px-1 pb-2.5 pt-3 text-sm font-medium", tab === "all" ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900")}
              >
                <Inbox className="size-4.5" aria-hidden="true" /> All stickies
                <span className="text-xs font-normal text-slate-400">{summary.total} on your board</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "images"} onClick={() => { setTab("images"); setImportantOnly(false); setPage(0); }}
                className={cn("-mb-px flex items-center gap-2 border-b-[3px] px-1 pb-2.5 pt-3 text-sm font-medium", tab === "images" ? "border-blue-600 text-blue-700" : "border-transparent text-slate-600 hover:text-slate-900")}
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
                <StickyRow key={note.client_key} note={note} selected={selectedKeys.includes(note.client_key)} onToggle={() => toggleKey(note.client_key)} onOpen={() => setReadingKey(note.client_key)} onToggleTask={(n) => void toggleTask(n)} />
              ))}
            </div>
          </>
        )}
      </div>

      {composeOpen && (
        <ComposeCard text={composeText} color={composeColor} busy={busy} notice={notice} onTextChange={setComposeText} onColorChange={setComposeColor} onClose={() => setComposeOpen(false)} onSubmit={(event) => void submitCompose(event)} />
      )}
    </AppShell>
  );
}
