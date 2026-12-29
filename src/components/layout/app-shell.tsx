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
import { InstallAppButton } from "@/components/layout/pwa-install";

import type { BoardPage } from "@/lib/dashboard";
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
  /** Board pages (Main + user pages) linked in the sidebar Pages menu. */
  pages?: BoardPage[] | undefined;
  activePageId?: string | null | undefined;
  pageCounts?: Record<string, number> | undefined;
  onSelectPage?: (pageId: string | null) => void;
  onNewPage?: () => void;
  trashCount?: number | null | undefined;
  userLabel?: string | null;
};


/** Real Google-app logo paths (Simple Icons, CC0), used by the floating dock. */
const DRIVE_LOGO = { d: "M12.01 1.485c-2.082 0-3.754.02-3.743.047.01.02 1.708 3.001 3.774 6.62l3.76 6.574h3.76c2.081 0 3.753-.02 3.742-.047-.005-.02-1.708-3.001-3.775-6.62l-3.76-6.574zm-4.76 1.73a789.828 789.861 0 0 0-3.63 6.319L0 15.868l1.89 3.298 1.885 3.297 3.62-6.335 3.618-6.33-1.88-3.287C8.1 4.704 7.255 3.22 7.25 3.214zm2.259 12.653-.203.348c-.114.198-.96 1.672-1.88 3.287a423.93 423.948 0 0 1-1.698 2.97c-.01.026 3.24.042 7.222.042h7.244l1.796-3.157c.992-1.734 1.85-3.23 1.906-3.323l.104-.167h-7.249z", fill: "#4285F4" };
const YOUTUBE_LOGO = { d: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z", fill: "#FF0000" };
const CALENDAR_LOGO = { d: "M18.316 5.684H24v12.632h-5.684V5.684zM5.684 24h12.632v-5.684H5.684V24zM18.316 5.684V0H1.895A1.894 1.894 0 0 0 0 1.895v16.421h5.684V5.684h12.632zm-7.207 6.25v-.065c.272-.144.5-.349.687-.617s.279-.595.279-.982c0-.379-.099-.72-.3-1.025a2.05 2.05 0 0 0-.832-.714 2.703 2.703 0 0 0-1.197-.257c-.6 0-1.094.156-1.481.467-.386.311-.65.671-.793 1.078l1.085.452c.086-.249.224-.461.413-.633.189-.172.445-.257.767-.257.33 0 .602.088.816.264a.86.86 0 0 1 .322.703c0 .33-.12.589-.36.778-.24.19-.535.284-.886.284h-.567v1.085h.633c.407 0 .748.109 1.02.327.272.218.407.499.407.843 0 .336-.129.614-.387.832s-.565.327-.924.327c-.351 0-.651-.103-.897-.311-.248-.208-.422-.502-.521-.881l-1.096.452c.178.616.505 1.082.977 1.401.472.319.984.478 1.538.477a2.84 2.84 0 0 0 1.293-.291c.382-.193.684-.458.902-.794.218-.336.327-.72.327-1.149 0-.429-.115-.797-.344-1.105a2.067 2.067 0 0 0-.881-.689zm2.093-1.931l.602.913L15 10.045v5.744h1.187V8.446h-.827l-2.158 1.557zM22.105 0h-3.289v5.184H24V1.895A1.894 1.894 0 0 0 22.105 0zm-3.289 23.5l4.684-4.684h-4.684V23.5zM0 22.105C0 23.152.848 24 1.895 24h3.289v-5.184H0v3.289z", fill: "#4285F4" };
const MESSAGES_LOGO = { d: "M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zM4.911 7.089h11.456a2.197 2.197 0 0 1 2.165 2.19v5.863a2.213 2.213 0 0 1-2.177 2.178H8.04c-1.174 0-2.04-.99-2.04-2.178v-4.639L4.503 7.905c-.31-.42-.05-.816.408-.816zm3.415 2.19c-.347 0-.68.21-.68.544 0 .334.333.544.68.544h7.905c.346 0 .68-.21.68-.544 0-.334-.334-.545-.68-.545zm0 2.177c-.347 0-.68.21-.68.544 0 .334.333.544.68.544h7.905c.346 0 .68-.21.68-.544 0-.334-.334-.544-.68-.544zm-.013 2.19c-.346 0-.68.21-.68.544 0 .334.334.544.68.544h5.728c.347 0 .68-.21.68-.544 0-.334-.333-.545-.68-.545z", fill: "#1A73E8" };

function BrandSvg({
  d,
  fill,
  label,
  className = "size-6",
}: {
  d: string;
  fill: string;
  label: string;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" className={cn("shrink-0", className)} role="img" aria-label={label}>
      <title>{label}</title>
      <path d={d} fill={fill} />
    </svg>
  );
}

function ContactsLogo({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("shrink-0", className)} role="img" aria-label="Google Contacts">
      <title>Google Contacts</title>
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z" fill="#4285F4" />
      <circle cx="12" cy="9.2" r="3.1" fill="#fff" />
      <path d="M5.4 17.6c1-2.6 3.6-4.1 6.6-4.1s5.6 1.5 6.6 4.1c-1.8 1.6-4.1 2.4-6.6 2.4s-4.8-.8-6.6-2.4Z" fill="#fff" />
    </svg>
  );
}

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
 * Floating app dock (Messages / Drive / YouTube / Calendar / Contacts / Journal).
 * Rendered by the dashboard shell and standalone on the board page, so the
 * quick switcher is available on every signed-in page. The active board
 * page (?page=) is preserved across dock jumps.
 */
export function AppDock({
  active = "none",
  raised = false,
  showOnMobile = false,
}: {
  active?: "dashboard" | "board" | "none";
  /** Sit above the board's bottom bar instead of the viewport bottom edge. */
  raised?: boolean;
  /** Show below the md breakpoint too (board page has no mobile nav). */
  showOnMobile?: boolean;
}) {
  // Read ?page= / ?view= after mount (not in the initializer) so a direct
  // load or refresh — SSR renders with no window — still picks them up.
  const [pageParam, setPageParam] = useState<string | null>(null);
  const [current, setCurrent] = useState(() => (active === "board" ? "board" : "messages"));
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      setPageParam(params.get("page"));
      const view = params.get("view");
      if (view === "messages") setCurrent("messages");
      else if (view === "files") setCurrent("drive");
      else if (view === "watch") setCurrent("youtube");
      else if (view === "contacts") setCurrent("contacts");
      else if (view === "journal") setCurrent("journal");
      else if (view === "calendar") setCurrent("calendar");
      else setCurrent(window.location.pathname.startsWith("/board") ? "board" : "messages");
    } catch {
      /* keep the prop-based default */
    }
  }, []);
  // Re-read ?page= when it changes without a navigation (the sidebar sets it
  // with history.replaceState, which fires no event) or on back/forward.
  useEffect(() => {
    const readPage = () => {
      try {
        setPageParam(new URLSearchParams(window.location.search).get("page"));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("popstate", readPage);
    window.addEventListener("scylla:page", readPage);
    return () => {
      window.removeEventListener("popstate", readPage);
      window.removeEventListener("scylla:page", readPage);
    };
  }, []);
  const withPage = (href: string) =>
    pageParam ? `${href}${href.includes("?") ? "&" : "?"}page=${encodeURIComponent(pageParam)}` : href;
  const itemClass =
    "relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100";
  const dot = (key: string) =>
    current === key ? (
      <span className="absolute -bottom-0.5 size-1 rounded-full bg-blue-600" aria-hidden="true" />
    ) : null;
  return (
    <nav
      aria-label="Quick switcher"
      className={cn(
        "fixed left-1/2 z-40 -translate-x-1/2 items-end gap-1 rounded-2xl border border-slate-200 bg-white/90 px-2 py-1.5 shadow-xl backdrop-blur",
        raised ? "bottom-20 md:bottom-16" : "bottom-4",
        showOnMobile ? "flex" : "hidden md:flex",
      )}
    >
      <a href={withPage("/dashboard?view=messages")} title="Messages — your messages" className={itemClass}>
        <BrandSvg {...MESSAGES_LOGO} label="Google Messages" /> Messages
        {dot("messages")}
      </a>
      <a href={withPage("/dashboard?view=files")} title="Drive — your files" className={itemClass}>
        <BrandSvg {...DRIVE_LOGO} label="Google Drive" /> Drive
        {dot("drive")}
      </a>
      <a href={withPage("/dashboard?view=watch")} title="YouTube — watch" className={itemClass}>
        <BrandSvg {...YOUTUBE_LOGO} label="YouTube" /> YouTube
        {dot("youtube")}
      </a>
      <a href={withPage("/board?view=calendar")} title="Calendar" className={itemClass}>
        <BrandSvg {...CALENDAR_LOGO} label="Google Calendar" /> Calendar
        {dot("calendar")}
      </a>
      <a href={withPage("/dashboard?view=contacts")} title="Contacts" className={itemClass}>
        <ContactsLogo /> Contacts
        {dot("contacts")}
      </a>
      <a href={withPage("/dashboard?view=journal")} title="Journal — daily entries" className={itemClass}>
        <BookOpen className="size-6 text-[#9334e6]" aria-label="Journal" aria-hidden="true" /> Journal
        {dot("journal")}
      </a>
    </nav>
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
  pages,
  activePageId,
  pageCounts,
  onSelectPage,
  onNewPage,
  trashCount,
  userLabel,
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
            <span aria-hidden="true" className="text-2xl">📌</span>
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
              title={userLabel ?? "Your private Scylla"}
              aria-label={userLabel ? `Signed in as ${userLabel}` : "Private workspace"}
              className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-emerald-500 text-sm font-semibold text-white"
            >
              {initial}
            </div>
          </div>
        </div>
      </header>

      <div className="flex items-start">
        {/* Sidebar — JMail sections rebuilt with real Scylla data */}
        <aside
          className={cn(
            "fixed bottom-0 left-0 top-16 z-40 w-[268px] shrink-0 overflow-y-auto bg-[#f8fafd] pb-28 transition-transform duration-200",
            "lg:sticky lg:h-[calc(100dvh-4rem)] lg:pb-24",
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
            </nav>
          </SidebarSection>

          <nav className="mt-3 space-y-0.5 px-3" aria-label="Board">
            <a href="/board" className={navItemClass(active === "board")}>
              <StickyNote className="size-5 shrink-0" aria-hidden="true" /> Freeform board
            </a>
            <a href="/board" className={navItemClass(false)}>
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
              {(pages ?? []).map((page) => (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => onSelectPage?.(page.id)}
                  aria-pressed={activePageId === page.id}
                  className={navItemClass(activePageId === page.id)}
                  title={`${page.name} — everything posted to this page, across all apps`}
                >
                  <Folder className="size-5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{page.name}</span>
                  <NavCount value={pageCounts?.[page.id]} />
                </button>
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
            {userLabel && (
              <button
                type="button"
                onClick={() => {
                  void fetch("/api/auth/logout", { method: "POST", credentials: "include" })
                    .catch(() => undefined)
                    .finally(() => {
                      window.location.href = "/login";
                    });
                }}
                className="mt-2.5 text-sm font-medium text-blue-700 hover:underline"
              >
                Log out ({userLabel})
              </button>
            )}
          </div>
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
