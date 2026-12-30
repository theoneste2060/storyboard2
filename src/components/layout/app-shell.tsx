import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Archive,
  ChevronDown,
  Folder,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  BookOpen,
  GraduationCap,
  LayoutGrid,
  ListChecks,
  Lock,
  Menu,
  Mic,
  PenLine,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";

import { QuickCapture } from "@/components/layout/quick-capture";
import { InstallAppButton, OfflineBanner } from "@/components/layout/pwa-install";
import { LogoMark } from "@/components/layout/logo";
import { ShellAccountLinks } from "@/components/layout/shell-account-links";
import { ShellTagsSection } from "@/components/layout/shell-tags-section";
import { AppDock, BrandSvg, ContactsLogo, CALENDAR_LOGO, DRIVE_LOGO, MESSAGES_LOGO, YOUTUBE_LOGO, navItemClass } from "@/components/layout/app-dock";

import { groupPagesByFolder, type BoardPage } from "@/lib/dashboard";
import { cn } from "@/lib/utils";

export type ShellFilter = "all" | "images" | "drawings" | "audio" | "locked" | "tasks" | "important" | "archived";

type AppShellProps = {
  children: ReactNode;
  active: "dashboard" | "board" | "none";
  /** Top search pill value (wired to the dashboard list search). */
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  /** Opens the Gmail-style compose card (dashboard quick capture). */
  onCompose?: () => void;
  /** Sidebar media filters + dock shortcuts. */
  onFilter?: (filter: ShellFilter) => void;
  activeFilter?: ShellFilter;
  /** Which app page is open (?view=), used to highlight the Apps menu. */
  activeAppView?: string | null | undefined;
  /** Quick-capture card submit (press N anywhere; see QuickCapture). */
  onQuickCapture?: (text: string, date: string) => boolean | void | Promise<boolean | void>;
  /** Dock dice button (JMail's "Random Page" analog). */
  noteCount?: number | undefined;
  imageCount?: number | undefined;
  taskCount?: number | undefined;
  importantCount?: number | null | undefined;
  archivedCount?: number | undefined;
  hashtags?: { tag: string; count: number }[] | undefined;
  onTag?: (tag: string) => void;
  /** Proper tags (SQLite mode) with per-tag note counts. */
  tags?: { name: string; count: number }[] | undefined;
  activeTag?: string | null | undefined;
  onSelectTag?: (tag: string | null) => void;
  /** Board pages (Main + user pages) linked in the sidebar Pages menu. */
  pages?: BoardPage[] | undefined;
  activePageId?: string | null | undefined;
  pageCounts?: Record<string, number> | undefined;
  onSelectPage?: (pageId: string | null) => void;
  onNewPage?: () => void;
  /** Sidebar page/folder management (rename/delete); Main has no actions. */
  onRenamePage?: ((page: BoardPage) => void) | undefined;
  onDeletePage?: ((page: BoardPage) => void) | undefined;
  onRenameFolder?: ((folder: string) => void) | undefined;
  onDeleteFolder?: ((folder: string) => void) | undefined;
  trashCount?: number | null | undefined;
  userLabel?: string | null;
  /** Profile avatar image URL (/api/media/<id>) when set. */
  avatarUrl?: string | null;
};



function NavCount({ value }: { value?: number | null | undefined }) {
  if (value === undefined || value === null) return null;
  return <span className="ml-auto text-xs text-slate-600">{value}</span>;
}

/** Collapsible sidebar dropdown section (Library, Labels, …). */
function SidebarSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-6 pb-1.5 pt-6 text-xs font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-700"
      >
        <ChevronDown
          className={cn("size-3.5 shrink-0 transition-transform", !open && "-rotate-90")}
          aria-hidden="true"
        />
        {title}
      </button>
      {open && children}
    </div>
  );
}

/**
 * JMail/Gmail-structured shell (learned from jmail.world, built fresh):
 * white top bar with pill search, light sidebar with a Compose pill and
 * counted sections, and a floating app dock. Content is always Scylla's
 * real data. Important stickies carry a ★ text prefix, so the Important
 * menu works without any schema.
 */
export function AppShell({
  children,
  active,
  searchValue,
  onSearchChange,
  onCompose,
  onFilter,
  activeFilter,
  activeAppView,
  onQuickCapture,
  noteCount,
  imageCount,
  taskCount,
  importantCount,
  archivedCount,
  hashtags,
  onTag,
  tags,
  activeTag,
  onSelectTag,
  pages,
  activePageId,
  pageCounts,
  onSelectPage,
  onNewPage,
  onRenamePage,
  onDeletePage,
  onRenameFolder,
  onDeleteFolder,
  trashCount,
  userLabel,
  avatarUrl,
}: AppShellProps) {
  const [navOpen, setNavOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [pagesOpen, setPagesOpen] = useState(true);
  const [labelsOpen, setLabelsOpen] = useState(true);
  const [appsSectionOpen, setAppsSectionOpen] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  // Read ?page= after mount (SSR-safe) so Apps links keep the board page.
  // `mounted` also defers the Apps active pill: the server renders it
  // inactive, so the first client render must match to hydrate cleanly;
  // the post-mount render then patches the highlight from the prop.
  const [pageParam, setPageParam] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const readPage = () => {
      try {
        setPageParam(new URLSearchParams(window.location.search).get("page"));
      } catch {
        /* SSR: keep null */
      }
    };
    readPage();
    // The Pages menu sets ?page= with history.replaceState (no navigation
    // event), so re-read on its custom event and on back/forward too —
    // otherwise the Apps links below would carry a stale page.
    window.addEventListener("popstate", readPage);
    window.addEventListener("scylla:page", readPage);
    return () => {
      window.removeEventListener("popstate", readPage);
      window.removeEventListener("scylla:page", readPage);
    };
  }, []);
  const currentApp = mounted ? (activeAppView ?? null) : null;
  const withPage = (href: string) =>
    pageParam ? `${href}${href.includes("?") ? "&" : "?"}page=${encodeURIComponent(pageParam)}` : href;

  useEffect(() => {
    if (window.innerWidth >= 1024) setNavOpen(true);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const initial = userLabel ? userLabel.charAt(0).toUpperCase() : "S";

  return (
    <div className="min-h-dvh bg-[#f8fafd] text-slate-800">
      {/* Top bar — JMail structure: menu, logo, pill search, actions, avatar */}
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="flex h-16 items-center gap-1 px-3 sm:gap-2 sm:px-4">
          <button
            type="button"
            onClick={() => setNavOpen((open) => !open)}
            className="rounded-full p-2.5 text-slate-700 hover:bg-slate-100"
            aria-label={navOpen ? "Hide navigation" : "Show navigation"}
            aria-expanded={navOpen}
          >
            {navOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <Link to="/dashboard" className="flex shrink-0 items-center gap-2" aria-label="Scylla home">
            <LogoMark className="size-8 shrink-0" />
            <span className="hidden text-[22px] font-medium tracking-tight text-slate-700 xs:inline sm:inline">
              Scylla
            </span>
          </Link>

          <div className="mx-2 flex h-12 flex-1 items-center gap-3 rounded-full bg-[#eaf1fb] px-4 text-slate-600 focus-within:bg-white focus-within:shadow sm:mx-6 sm:max-w-2xl">
            <Search className="size-5 shrink-0" aria-hidden="true" />
            <label htmlFor="shellSearch" className="sr-only">Search stickies</label>
            <input
              id="shellSearch"
              ref={searchRef}
              type="search"
              value={searchValue ?? ""}
              onChange={(event) => onSearchChange?.(event.target.value)}
              placeholder="Search notes…"
              className="min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-500"
            />
            <kbd className="hidden shrink-0 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 lg:inline-block">
              Ctrl K
            </kbd>
          </div>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <a
              href={withPage("/dashboard?view=assistant")}
              title="Ask your stickies — answers cite your notes"
              className="hidden items-center gap-1.5 rounded-full border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:border-purple-300 hover:text-purple-700 md:inline-flex"
            >
              <Sparkles className="size-4" aria-hidden="true" /> Story AI
            </a>
            <a
              href="/board"
              title="Sync settings live on the board"
              aria-label="Open board sync settings"
              className="rounded-full p-2.5 text-slate-700 hover:bg-slate-100"
            >
              <Settings className="size-5" aria-hidden="true" />
            </a>
            <div className="relative">
              <button
                type="button"
                onClick={() => setAppsOpen((open) => !open)}
                aria-label="Switch workspace"
                aria-expanded={appsOpen}
                className="rounded-full p-2.5 text-slate-700 hover:bg-slate-100"
              >
                <LayoutGrid className="size-5" aria-hidden="true" />
              </button>
              {appsOpen && (
                <div className="absolute right-0 top-12 z-50 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  <Link
                    to="/dashboard"
                    onClick={() => setAppsOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-slate-100"
                  >
                    <LayoutDashboard className="size-5 text-slate-600" aria-hidden="true" />
                    Command Center
                    {active === "dashboard" && <span className="ml-auto size-2 rounded-full bg-blue-600" aria-label="current" />}
                  </Link>
                  <a href="/board" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-slate-100">
                    <StickyNote className="size-5 text-slate-600" aria-hidden="true" />
                    Freeform board
                  </a>
                  <a href="/board#trash" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-slate-100">
                    <Trash2 className="size-5 text-slate-600" aria-hidden="true" />
                    Trash
                    {trashCount !== undefined && trashCount !== null && (
                      <span className="ml-auto text-xs text-slate-500">{trashCount}</span>
                    )}
                  </a>
                </div>
              )}
            </div>
            <div
              title={userLabel ?? "Your private Scylla"}
              aria-label={userLabel ? `Signed in as ${userLabel}` : "Private workspace"}
              className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 to-emerald-500 text-sm font-semibold text-white"
            >
              {avatarUrl ? <img src={avatarUrl} alt="" className="size-full object-cover" /> : initial}
            </div>
          </div>
        </div>
      </header>

      <div className="flex items-start">
        {/* Sidebar — JMail sections rebuilt with real Scylla data */}
        <aside
          className={cn(
            "fixed bottom-0 left-0 top-16 z-40 w-[268px] shrink-0 overflow-y-auto bg-[#f8fafd] pb-28 transition-transform duration-200",
            "lg:sticky lg:top-16 lg:h-[calc(100dvh-4rem)] lg:pb-24",
            navOpen ? "translate-x-0" : "-translate-x-full lg:-ml-[268px]",
          )}
          aria-label="Workspace navigation"
        >
          <div className="px-3 pb-2 pt-3">
            <button
              type="button"
              title="New sticky — or press N anywhere to quick-capture"
              onClick={onCompose}
              className="flex w-full items-center gap-3 rounded-full bg-[#c2e7ff] px-5 py-3.5 text-[15px] font-medium text-slate-800 shadow-sm transition hover:shadow-md"
            >
              <PenLine className="size-5" aria-hidden="true" /> New sticky
            </button>
          </div>

          <SidebarSection
            title="Library"
            open={libraryOpen}
            onToggle={() => setLibraryOpen((open) => !open)}
          >
            <nav className="space-y-0.5 px-3" aria-label="Stickies">
              <button type="button" onClick={() => onFilter?.("all")} className={navItemClass(active === "dashboard" && activeFilter === "all")}>
                <Inbox className="size-5 shrink-0" aria-hidden="true" /> All stickies
                <NavCount value={noteCount} />
              </button>
              <button type="button" onClick={() => onFilter?.("images")} className={navItemClass(activeFilter === "images")}>
                <ImageIcon className="size-5 shrink-0" aria-hidden="true" /> Images
                <NavCount value={imageCount} />
              </button>
              <button type="button" onClick={() => onFilter?.("drawings")} className={navItemClass(activeFilter === "drawings")}>
                <PenLine className="size-5 shrink-0" aria-hidden="true" /> Drawings
              </button>
              <button type="button" onClick={() => onFilter?.("audio")} className={navItemClass(activeFilter === "audio")}>
                <Mic className="size-5 shrink-0" aria-hidden="true" /> Voice notes
              </button>
              <button type="button" onClick={() => onFilter?.("locked")} className={navItemClass(activeFilter === "locked")}>
                <Lock className="size-5 shrink-0" aria-hidden="true" /> Locked
              </button>
              <button type="button" onClick={() => onFilter?.("tasks")} className={navItemClass(activeFilter === "tasks")}>
                <ListChecks className="size-5 shrink-0" aria-hidden="true" /> Tasks ☐
                <NavCount value={taskCount} />
              </button>
              <button type="button" onClick={() => onFilter?.("important")} className={navItemClass(activeFilter === "important")}>
                <Star
                  className={cn("size-5 shrink-0", activeFilter === "important" && "fill-amber-500 text-amber-500")}
                  aria-hidden="true"
                />{" "}
                Important
                <NavCount value={importantCount} />
              </button>
              <button type="button" onClick={() => onFilter?.("archived")} className={navItemClass(activeFilter === "archived")}>
                <Archive className="size-5 shrink-0" aria-hidden="true" /> Archived
                <NavCount value={archivedCount} />
              </button>
            </nav>
          </SidebarSection>

          <SidebarSection
            title="Apps"
            open={appsSectionOpen}
            onToggle={() => setAppsSectionOpen((open) => !open)}
          >
            <nav className="space-y-0.5 px-3" aria-label="App pages">
              <a href={withPage("/dashboard?view=messages")} title="Messages — your messages" className={navItemClass(currentApp === "messages")}>
                <BrandSvg {...MESSAGES_LOGO} label="Google Messages" className="size-5" /> Messages
              </a>
              <a href={withPage("/dashboard?view=files")} title="Drive — your files" className={navItemClass(currentApp === "files")}>
                <BrandSvg {...DRIVE_LOGO} label="Google Drive" className="size-5" /> Drive
              </a>
              <a href={withPage("/dashboard?view=watch")} title="YouTube — watch" className={navItemClass(currentApp === "watch")}>
                <BrandSvg {...YOUTUBE_LOGO} label="YouTube" className="size-5" /> YouTube
              </a>
              <a href={withPage("/board?view=calendar")} title="Calendar — trace years, months, weeks, days" className={navItemClass(currentApp === "calendar")}>
                <BrandSvg {...CALENDAR_LOGO} label="Google Calendar" className="size-5" /> Calendar
              </a>
              <a href={withPage("/dashboard?view=contacts")} title="Contacts — saved people" className={navItemClass(currentApp === "contacts")}>
                <ContactsLogo className="size-5" /> Contacts
              </a>
              <a href={withPage("/dashboard?view=journal")} title="Journal — daily entries & memory archive" className={navItemClass(currentApp === "journal")}>
                <BookOpen className="size-5 shrink-0 text-[#9334e6]" aria-hidden="true" /> Journal
              </a>
              <a href={withPage("/dashboard?view=flashcards")} title="Flashcards — verse memory" className={navItemClass(currentApp === "flashcards")}>
                <GraduationCap className="size-5 shrink-0 text-[#9334e6]" aria-hidden="true" /> Flashcards
              </a>
              <a href={withPage("/dashboard?view=assistant")} title="Assistant — ask your board" className={navItemClass(currentApp === "assistant")}>
                <Sparkles className="size-5 shrink-0 text-[#9334e6]" aria-hidden="true" /> Assistant
              </a>
            </nav>
          </SidebarSection>

          <nav className="mt-3 space-y-0.5 px-3" aria-label="Board">
            <a href="/board" className={navItemClass(active === "board")}>
              <StickyNote className="size-5 shrink-0" aria-hidden="true" /> Freeform board
            </a>
            <a href="/board#trash" className={navItemClass(false)}>
              <Trash2 className="size-5 shrink-0" aria-hidden="true" /> Trash
              <NavCount value={trashCount} />
            </a>
          </nav>

          <SidebarSection
            title="Pages"
            open={pagesOpen}
            onToggle={() => setPagesOpen((open) => !open)}
          >
            <nav className="space-y-0.5 px-3" aria-label="Pages">
              <button
                type="button"
                onClick={() => onSelectPage?.(null)}
                aria-pressed={!activePageId}
                className={navItemClass(!activePageId)}
              >
                <LayoutGrid className="size-5 shrink-0" aria-hidden="true" /> All pages
                <NavCount value={noteCount} />
              </button>
              {groupPagesByFolder(pages ?? []).map((group) => (
                <div key={group.folder ?? "__ungrouped"}>
                  {group.folder && (
                    <div className="group flex items-center gap-1 px-3 pb-0.5 pt-2">
                      <p className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {group.folder}
                      </p>
                      {onRenameFolder && (
                        <button type="button" onClick={() => onRenameFolder(group.folder ?? "")} aria-label={`Rename folder ${group.folder}`} title={`Rename folder ${group.folder}`} className="rounded-full p-1 text-slate-400 opacity-0 transition hover:bg-slate-200 hover:text-slate-700 focus:opacity-100 group-hover:opacity-100">
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {onDeleteFolder && (
                        <button type="button" onClick={() => onDeleteFolder(group.folder ?? "")} aria-label={`Delete folder ${group.folder}`} title={`Delete folder ${group.folder}`} className="rounded-full p-1 text-slate-400 opacity-0 transition hover:bg-red-100 hover:text-red-600 focus:opacity-100 group-hover:opacity-100">
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                  {group.pages.map((page) => (
                    <div key={page.id} className="group relative">
                      <button
                        type="button"
                        onClick={() => onSelectPage?.(page.id)}
                        aria-pressed={activePageId === page.id}
                        className={navItemClass(activePageId === page.id)}
                        style={page.id !== "main" && (onRenamePage || onDeletePage) ? { paddingRight: "3.75rem" } : undefined}
                        title={`${page.folder ? `${page.folder} / ` : ""}${page.name} — everything posted to this page, across all apps`}
                      >
                        <Folder className="size-5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{page.name}</span>
                        <NavCount value={pageCounts?.[page.id]} />
                      </button>
                      {page.id !== "main" && onRenamePage && (
                        <button type="button" onClick={() => onRenamePage(page)} aria-label={`Rename page ${page.name}`} title={`Rename page ${page.name}`} className="absolute right-9 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 opacity-0 transition hover:bg-slate-200 hover:text-slate-700 focus:opacity-100 group-hover:opacity-100">
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {page.id !== "main" && onDeletePage && (
                        <button type="button" onClick={() => onDeletePage(page)} aria-label={`Delete page ${page.name}`} title={`Delete page ${page.name}`} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 opacity-0 transition hover:bg-red-100 hover:text-red-600 focus:opacity-100 group-hover:opacity-100">
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ))}
              {onNewPage && (
                <button type="button" onClick={onNewPage} className={navItemClass(false)}>
                  <Plus className="size-5 shrink-0" aria-hidden="true" /> New page
                </button>
              )}
            </nav>
          </SidebarSection>

          <SidebarSection
            title="Labels"
            open={labelsOpen}
            onToggle={() => setLabelsOpen((open) => !open)}
          >
            <div className="space-y-0.5 px-3" aria-label="Labels">
              {hashtags && hashtags.length > 0 ? (
                hashtags.map(({ tag, count }) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onTag?.(tag)}
                    className={navItemClass(searchValue === tag)}
                  >
                    <span className="size-5 shrink-0 text-center text-sm font-bold text-blue-700" aria-hidden="true">#</span>
                    {tag.slice(1)}
                    <NavCount value={count} />
                  </button>
                ))
              ) : (
                <p className="px-3 py-1 text-xs leading-relaxed text-slate-400">
                  Add #hashtags in sticky text to create labels.
                </p>
              )}
            </div>
          </SidebarSection>

          <ShellTagsSection tags={tags} activeTag={activeTag} onSelectTag={onSelectTag} />

          <div className="mx-3 mt-6 rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Lock className="size-4 text-emerald-600" aria-hidden="true" /> Private workspace
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Your private Scylla · v1
              {noteCount !== undefined
                ? ` · ${noteCount} stickies${imageCount !== undefined ? ` · ${imageCount} images` : ""}`
                : ""}
            </p>
            <ShellAccountLinks userLabel={userLabel} avatarUrl={avatarUrl} />
          </div>
          <OfflineBanner />
          <InstallAppButton />
        </aside>

        {/* Main pane */}
        <main className="min-w-0 flex-1 pb-28 md:pb-20">{children}</main>
      </div>

      <AppDock active={active} />
      {onQuickCapture && <QuickCapture onSubmit={onQuickCapture} />}

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white md:hidden" aria-label="Mobile">
        <div className="grid grid-cols-3 text-center text-xs font-medium">
          <Link
            to="/dashboard"
            className={cn(
              "flex flex-col items-center gap-1 py-2.5",
              active === "dashboard" ? "text-blue-700" : "text-slate-500",
            )}
          >
            <LayoutDashboard className="size-5" aria-hidden="true" /> Home
          </Link>
          <a href="/board" className="flex flex-col items-center gap-1 py-2.5 text-slate-500">
            <StickyNote className="size-5" aria-hidden="true" /> Board
          </a>
          <button type="button" onClick={onCompose} className="flex flex-col items-center gap-1 py-2.5 text-slate-500">
            <PenLine className="size-5" aria-hidden="true" /> New
          </button>
        </div>
      </nav>
    </div>
  );
}
