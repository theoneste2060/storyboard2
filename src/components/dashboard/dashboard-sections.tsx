import type { RefObject } from "react";
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Dices,
  Lock,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { noteTitle, type UpcomingTask } from "@/lib/dashboard";
import { cn } from "@/lib/utils";

/**
 * Dashboard chrome sections (status cards, overview banner, inbox toolbar),
 * extracted from the dashboard route to respect the 600-line lint.
 */

export function StatusCards({ status }: { status: string }) {
  return (
    <>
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
    </>
  );
}

export function OverviewBanner({
  bannerOpen,
  onToggleBanner,
  dateParts,
  namePart,
  summary,
  upcoming,
  onRandom,
}: {
  bannerOpen: boolean;
  onToggleBanner: () => void;
  dateParts: { today: string; greeting: string } | null;
  namePart: string | null | undefined;
  summary: { total: number; withImage: number; withDrawing: number; withAudio: number };
  upcoming: UpcomingTask[];
  onRandom: () => void;
}) {
  return (
    <section className="rounded-2xl bg-[#eef3fd] px-4 py-3.5 sm:px-5" aria-label="Board overview">
      <button
        type="button"
        onClick={onToggleBanner}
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
          {summary.total === 1 ? "sticky" : "stickies"} ({summary.withImage} with images, {summary.withDrawing}{" "}
          drawings, {summary.withAudio} voice notes{dateParts ? ` · ${dateParts.today}` : ""}).{" "}
          <button type="button" onClick={onRandom} className="font-medium text-blue-700 hover:underline">
            Open a random sticky
          </button>{" "}
          or search above.
          {upcoming[0] && (
            <>
              {" "}Upcoming: <strong>{upcoming.length}</strong> open{upcoming.length === 1 ? "task" : "tasks"} due —
              next: {noteTitle(upcoming[0].note)} ({upcoming[0].due}).
            </>
          )}
        </p>
      )}
    </section>
  );
}

export function InboxToolbar({
  allPageSelected,
  onTogglePageSelection,
  onRefresh,
  onRandom,
  onScreenshotAsk,
  busy,
  screenshotInputRef,
  onScreenshotFiles,
  mediaFilter,
  onMediaFilter,
  sortMode,
  onSortMode,
  selectedCount,
  onDeleteSelected,
  rangeFrom,
  rangeTo,
  sortedCount,
  safePage,
  totalPages,
  onFirstPage,
  onPrevPage,
  onNextPage,
  onLastPage,
}: {
  allPageSelected: boolean;
  onTogglePageSelection: () => void;
  onRefresh: () => void;
  onRandom: () => void;
  onScreenshotAsk: () => void;
  busy: boolean;
  screenshotInputRef: RefObject<HTMLInputElement | null>;
  onScreenshotFiles: (files: File[]) => void;
  mediaFilter: string;
  onMediaFilter: (value: string) => void;
  sortMode: string;
  onSortMode: (value: string) => void;
  selectedCount: number;
  onDeleteSelected: () => void;
  rangeFrom: number;
  rangeTo: number;
  sortedCount: number;
  safePage: number;
  totalPages: number;
  onFirstPage: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onLastPage: () => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-1 px-1 text-sm text-slate-600">
        <input
          type="checkbox"
          checked={allPageSelected}
          onChange={() => onTogglePageSelection()}
          aria-label="Select all stickies on this page"
          className="size-4 accent-blue-600"
        />
      </label>
      <button
        type="button"
        onClick={onRefresh}
        title="Refresh from the server"
        aria-label="Refresh"
        className="rounded-full p-2 text-slate-700 hover:bg-slate-200/70"
      >
        <RefreshCw className="size-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onRandom}
        className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        <Dices className="size-4" aria-hidden="true" /> Random sticky
      </button>
      <button
        type="button"
        onClick={onScreenshotAsk}
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        <Camera className="size-4" aria-hidden="true" /> Screenshot
      </button>
      <input
        ref={screenshotInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Add a message screenshot"
        onChange={(event) => {
          const picked = event.target.files ? [...event.target.files] : [];
          event.target.value = "";
          if (picked.length)
            onScreenshotFiles(picked);
        }}
      />
      <select
        value={mediaFilter}
        onChange={(event) => onMediaFilter(event.target.value)}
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
        onChange={(event) => onSortMode(event.target.value)}
        aria-label="Sort stickies"
        className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
      >
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
        <option value="title">Title A–Z</option>
      </select>
      {selectedCount > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={onDeleteSelected}
          className="inline-flex items-center gap-2 rounded-full bg-red-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
        >
          <Trash2 className="size-4" aria-hidden="true" /> Delete {selectedCount}
        </button>
      )}
      <span className="ml-auto flex items-center gap-1 text-sm text-slate-600">
        {rangeFrom}–{rangeTo} of {sortedCount}
        <button type="button" disabled={safePage === 0} onClick={onFirstPage} aria-label="First page" className="rounded-full p-1.5 hover:bg-slate-200/70 disabled:opacity-40">
          <ChevronsLeft className="size-4.5" aria-hidden="true" />
        </button>
        <button type="button" disabled={safePage === 0} onClick={onPrevPage} aria-label="Previous page" className="rounded-full p-1.5 hover:bg-slate-200/70 disabled:opacity-40">
          <ChevronLeft className="size-4.5" aria-hidden="true" />
        </button>
        <button type="button" disabled={safePage >= totalPages - 1} onClick={onNextPage} aria-label="Next page" className="rounded-full p-1.5 hover:bg-slate-200/70 disabled:opacity-40">
          <ChevronRight className="size-4.5" aria-hidden="true" />
        </button>
        <button type="button" disabled={safePage >= totalPages - 1} onClick={onLastPage} aria-label="Last page" className="rounded-full p-1.5 hover:bg-slate-200/70 disabled:opacity-40">
          <ChevronsRight className="size-4.5" aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}
