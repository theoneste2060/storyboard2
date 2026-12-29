import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  Clock,
  Dices,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  Lock,
  Menu,
  Mic,
  PenLine,
  Search,
  Settings,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type ShellFilter = "all" | "images" | "drawings" | "audio" | "locked" | "tasks";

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
  /** Dock dice button (JMail's "Random Page" analog). */
  onRandomSticky?: () => void;
  noteCount?: number | undefined;
  imageCount?: number | undefined;
  taskCount?: number | undefined;
  hashtags?: { tag: string; count: number }[] | undefined;
  onTag?: (tag: string) => void;
  trashCount?: number | null | undefined;
  userLabel?: string | null;
};

function navItemClass(isActive: boolean, disabled = false) {
  return cn(
    "flex w-full items-center gap-3 rounded-full px-3 py-2 text-sm transition-colors",
    disabled
      ? "cursor-not-allowed text-slate-400"
      : isActive
        ? "bg-[#d3e3fd] font-semibold text-slate-900"
        : "text-slate-800 hover:bg-slate-200/70",
  );
}

function NavCount({ value }: { value?: number | null | undefined }) {
  if (value === undefined || value === null) return null;
  return <span className="ml-auto text-xs text-slate-600">{value}</span>;
}

/**
 * JMail/Gmail-structured shell (learned from jmail.world, built fresh):
 * white top bar with pill search, light sidebar with a Compose pill and
 * counted sections, and a floating app dock. Content is always Story-Board's
 * real data — gated items (tags/tasks via labels) stay disabled until the
 * Phase 1 schema lands.
 */
export function AppShell({
  children,
  active,
  searchValue,
  onSearchChange,
  onCompose,
  onFilter,
  activeFilter,
  onRandomSticky,
  noteCount,
  imageCount,
  taskCount,
  hashtags,
  onTag,
  trashCount,
  userLabel,
}: AppShellProps) {
  const [navOpen, setNavOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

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
    <div className="min-h-dvh bg-[#f6f8fc] text-slate-800">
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
          <Link to="/dashboard" className="flex shrink-0 items-center gap-2" aria-label="Story-Board home">
            <span aria-hidden="true" className="text-2xl">📌</span>
            <span className="hidden text-[22px] font-medium tracking-tight text-slate-700 xs:inline sm:inline">
              Story-Board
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
            <button
              type="button"
              disabled
              title="Story AI arrives in Phase 4 — answers will cite your stickies"
              className="hidden items-center gap-1.5 rounded-full border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-400 md:inline-flex"
            >
              <Sparkles className="size-4" aria-hidden="true" /> Story AI
              <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                Phase 4
              </span>
            </button>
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
                  <a href="/board" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-slate-100">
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
              title={userLabel ?? "Your private Story-Board"}
              aria-label={userLabel ? `Signed in as ${userLabel}` : "Private workspace"}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-emerald-500 text-sm font-semibold text-white"
            >
              {initial}
            </div>
          </div>
        </div>
      </header>

      <div className="flex items-start">
        {/* Sidebar — JMail sections rebuilt with real Story-Board data */}
        <aside
          className={cn(
            "fixed bottom-0 left-0 top-16 z-40 w-[268px] shrink-0 overflow-y-auto bg-[#f6f8fc] pb-28 transition-transform duration-200",
            "lg:sticky lg:h-[calc(100dvh-4rem)] lg:pb-24",
            navOpen ? "translate-x-0" : "-translate-x-full lg:-ml-[268px]",
          )}
          aria-label="Workspace navigation"
        >
          <div className="px-3 pb-2 pt-3">
            <button
              type="button"
              onClick={onCompose}
              className="flex w-full items-center gap-3 rounded-full bg-[#c2e7ff] px-5 py-3.5 text-[15px] font-medium text-slate-800 shadow-sm transition hover:shadow-md"
            >
              <PenLine className="size-5" aria-hidden="true" /> New sticky
            </button>
          </div>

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
            <a href="/board" className={navItemClass(active === "board")}>
              <StickyNote className="size-5 shrink-0" aria-hidden="true" /> Freeform board
            </a>
            <a href="/board" className={navItemClass(false)}>
              <Trash2 className="size-5 shrink-0" aria-hidden="true" /> Trash
              <NavCount value={trashCount} />
            </a>
          </nav>

          <p className="px-6 pb-1 pt-6 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Labels
          </p>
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
            <button type="button" disabled title="Important/pin arrives with the Phase 1 schema" className={navItemClass(false, true)}>
              <Clock className="size-5 shrink-0" aria-hidden="true" /> Important ☆
              <span className="ml-auto rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                Phase 1 schema
              </span>
            </button>
          </div>

          <div className="mx-3 mt-6 rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Lock className="size-4 text-emerald-600" aria-hidden="true" /> Private workspace
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Single private user · v1
              {noteCount !== undefined
                ? ` · ${noteCount} stickies${imageCount !== undefined ? ` · ${imageCount} images` : ""}`
                : ""}
            </p>
          </div>
        </aside>

        {/* Main pane */}
        <main className="min-w-0 flex-1 pb-28 md:pb-20">{children}</main>
      </div>

      {/* Floating app dock — JMail's bottom switcher, rebuilt with real actions */}
      <nav
        aria-label="Quick switcher"
        className="fixed bottom-4 left-1/2 z-40 hidden -translate-x-1/2 items-end gap-1 rounded-2xl border border-slate-200 bg-white/90 px-2 py-1.5 shadow-xl backdrop-blur md:flex"
      >
        <a href="/board" title="Freeform board" className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100">
          <StickyNote className="size-5" aria-hidden="true" /> Board
        </a>
        <Link
          to="/dashboard"
          title="Command Center"
          className={cn(
            "relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-medium hover:bg-slate-100",
            active === "dashboard" ? "text-blue-700" : "text-slate-600",
          )}
        >
          <LayoutDashboard className="size-5" aria-hidden="true" /> Home
          {active === "dashboard" && <span className="absolute -bottom-0.5 size-1 rounded-full bg-blue-600" aria-hidden="true" />}
        </Link>
        <button
          type="button"
          onClick={onRandomSticky}
          title="Open a random sticky"
          className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
        >
          <Dices className="size-5" aria-hidden="true" /> Random
        </button>
        <button
          type="button"
          onClick={() => onFilter?.("images")}
          title="Stickies with images"
          className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
        >
          <ImageIcon className="size-5" aria-hidden="true" /> Images
        </button>
        <a href="/board" title="Trash (on the board)" className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100">
          <Trash2 className="size-5" aria-hidden="true" /> Trash
        </a>
      </nav>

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
