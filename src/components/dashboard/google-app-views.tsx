import { useRef, type ReactNode } from "react";
import {
  Archive,
  ArrowLeft,
  Camera,
  Clapperboard,
  ExternalLink,
  FileArchive,
  FileText,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  ImagePlus,
  LayoutGrid,
  Link2,
  Mic,
  PenLine,
  Pencil,
  Play,
  Plus,
  Trash2,
} from "lucide-react";

import { pageChipClass } from "@/components/dashboard/use-board-pages";
import { StickyRow } from "@/components/dashboard/sticky-views";
import {
  driveFileKind,
  mediaFileNotes,
  noteTitle,
  parseDriveFileRef,
  watchNotes,
  watchTitle,
  youtubeIdFromText,
  type BoardNoteLike,
  type BoardPage,
} from "@/lib/dashboard";

/**
 * Google-app-style sections for the floating dock, all over real board data:
 * Drive-like Files (media library with folders = board pages), YouTube-like
 * Watch (theater grid of links/screenshots/videos), a dedicated Messages
 * page (the inbox list with compose + screenshot), and Contacts (saved
 * contact stickies from the form plus a directory derived from #hashtags).
 * Calendar is the board calendar view.
 */

const ALL_FILE_TYPES =
  "image/*,audio/*,video/*,.pdf,.txt,.csv,.md,.json,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.zip,.rar,.7z";

/** First meaningful line, skipping the drive-file:<id>:<kind> marker line. */
function fileTitle(note: BoardNoteLike): string {
  const line = (note.text || "")
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l && !l.toLowerCase().startsWith("drive-file:") && !youtubeIdFromText(l));
  return line || noteTitle(note);
}

function Badge({ icon, label }: { icon: ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
      {icon} {label}
    </span>
  );
}

function badge(icon: ReactNode, label: string) {
  return <Badge icon={icon} label={label} />;
}

function MediaBadge({ note }: { note: BoardNoteLike }) {
  if (youtubeIdFromText(note.text))
    return badge(<Play className="size-3.5" aria-hidden="true" />, "YouTube");
  switch (driveFileKind(note)) {
    case "image":
      return badge(<ImageIcon className="size-3.5" aria-hidden="true" />, "Image");
    case "drawing":
      return badge(<PenLine className="size-3.5" aria-hidden="true" />, "Drawing");
    case "audio":
      return badge(<Mic className="size-3.5" aria-hidden="true" />, "Voice note");
    case "video":
      return badge(<Clapperboard className="size-3.5" aria-hidden="true" />, "Video");
    case "document":
      return badge(<FileText className="size-3.5" aria-hidden="true" />, "Document");
    case "archive":
      return badge(<Archive className="size-3.5" aria-hidden="true" />, "Archive");
    default:
      return badge(<FileText className="size-3.5" aria-hidden="true" />, "File");
  }
}

export function AppViewHeader({
  title,
  subtitle,
  onBack,
  actions,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start gap-3">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to all stickies"
        className="mt-0.5 rounded-full p-2 text-slate-600 hover:bg-slate-200/70"
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-600">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

function EmptyState({ children }: { children: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-sm text-slate-600">
      {children}
    </div>
  );
}

export const actionButtonClass =
  "inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50";

export const primaryButtonClass =
  "inline-flex items-center gap-1.5 rounded-full bg-[#0b57d0] px-3.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-[#0842a3] disabled:opacity-50";

export function FilesView({
  notes,
  pages,
  activePageId,
  onSelectPage,
  onCreateFolder,
  onUploadFiles,
  uploading,
  onBack,
  onOpen,
  onRenameFile,
  onDeleteFile,
  onRenamePage,
  onDeletePage,
}: {
  notes: BoardNoteLike[];
  pages: BoardPage[];
  activePageId: string | null;
  onSelectPage: (pageId: string | null) => void;
  onCreateFolder: (name: string) => void;
  onUploadFiles: (files: File[]) => void;
  uploading: boolean;
  onBack: () => void;
  onOpen: (note: BoardNoteLike) => void;
  /** File rename/delete (Drive cards); omitted = actions hidden. */
  onRenameFile?: ((note: BoardNoteLike, name: string) => void) | undefined;
  onDeleteFile?: ((note: BoardNoteLike) => void) | undefined;
  /** Folder (= page) rename/delete on the chips; Main excluded. */
  onRenamePage?: ((page: BoardPage) => void) | undefined;
  onDeletePage?: ((page: BoardPage) => void) | undefined;
}) {
  const files = mediaFileNotes(notes);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files ? [...event.target.files] : [];
    event.target.value = "";
    if (picked.length)
      onUploadFiles(picked);
  }

  function handleNewFolder() {
    const name = window.prompt("New Drive folder name — e.g. Forex, Kilanja, Geotesta, Bible Study:");
    if (name?.trim())
      onCreateFolder(name.trim());
  }

  function handleRenameFile(note: BoardNoteLike) {
    const name = window.prompt("Rename file:", fileTitle(note));
    if (name?.trim())
      onRenameFile?.(note, name.trim());
  }

  function handleDeleteFile(note: BoardNoteLike) {
    if (window.confirm(`Delete "${fileTitle(note)}"? The stored file is removed and its sticky moves to Trash.`))
      onDeleteFile?.(note);
  }

  return (
    <section aria-label="Files">
      <AppViewHeader
        title="Drive · Files"
        subtitle="Documents, images, zip folders, videos and audio — organized into folders (your board pages)."
        onBack={onBack}
        actions={
          <>
            <button type="button" onClick={handleNewFolder} className={actionButtonClass}>
              <FolderPlus className="size-4" aria-hidden="true" /> New folder
            </button>
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading} className={primaryButtonClass}>
              <Plus className="size-4" aria-hidden="true" /> {uploading ? "Uploading…" : "Add new"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ALL_FILE_TYPES}
              className="hidden"
              aria-label="Choose files to add to Drive"
              onChange={handleFiles}
            />
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Folders">
        <button
          type="button"
          onClick={() => onSelectPage(null)}
          aria-pressed={activePageId === null}
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ${
            activePageId === null
              ? "bg-[#d3e3fd] text-blue-950"
              : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
          }`}
        >
          <Folder className="size-4" aria-hidden="true" /> All files
        </button>
        {pages.map((page) => (
          <span key={page.id} className="inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onSelectPage(page.id)}
              aria-pressed={activePageId === page.id}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ${
                activePageId === page.id
                  ? "bg-[#d3e3fd] text-blue-950"
                  : "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
              }`}
            >
              <Folder className="size-4" aria-hidden="true" /> {page.name}
            </button>
            {page.id !== "main" && onRenamePage && (
              <button type="button" onClick={() => onRenamePage(page)} aria-label={`Rename page ${page.name}`} title={`Rename page ${page.name}`} className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700">
                <Pencil className="size-3.5" aria-hidden="true" />
              </button>
            )}
            {page.id !== "main" && onDeletePage && (
              <button type="button" onClick={() => onDeletePage(page)} aria-label={`Delete page ${page.name}`} title={`Delete page ${page.name}`} className="rounded-full p-1.5 text-slate-400 transition hover:bg-red-100 hover:text-red-600">
                <Trash2 className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
      </div>
      {files.length === 0 ? (
        <EmptyState>
          No files here yet — use “Add new” to upload documents, images, zip folders, videos or audio.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {files.map((note) => {
            const ref = parseDriveFileRef(note.text);
            const kind = driveFileKind(note);
            const imageSrc = note.image_url || note.drawing_url || "";
            return (
              <div
                key={note.client_key}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md"
              >
                <button type="button" onClick={() => onOpen(note)} className="block w-full text-left">
                  {ref?.category === "video" ? (
                    <video
                      src={ref.url}
                      preload="metadata"
                      muted
                      playsInline
                      className="h-36 w-full bg-slate-900 object-contain"
                    />
                  ) : imageSrc ? (
                    <img src={imageSrc} alt="" className="h-36 w-full object-cover" />
                  ) : (
                    <span className="flex h-36 items-center justify-center bg-slate-50 text-slate-400">
                      {kind === "audio" ? (
                        <Mic className="size-10" aria-hidden="true" />
                      ) : kind === "archive" ? (
                        <FileArchive className="size-10" aria-hidden="true" />
                      ) : (
                        <FileText className="size-10" aria-hidden="true" />
                      )}
                    </span>
                  )}
                  <span className="block px-3.5 pt-3">
                    <span className="block truncate text-sm font-medium text-slate-900">{fileTitle(note)}</span>
                  </span>
                </button>
                <span className="flex items-center justify-between px-3.5 pb-3 pt-1">
                  <MediaBadge note={note} />
                  <span className="flex items-center gap-2">
                    {onRenameFile && (
                      <button
                        type="button"
                        onClick={() => handleRenameFile(note)}
                        disabled={!!note.locked}
                        aria-label={`Rename file ${fileTitle(note)}`}
                        title={note.locked ? "Locked sticky — unlock on the board to rename" : "Rename file"}
                        className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 disabled:opacity-40"
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                    {onDeleteFile && (
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(note)}
                        disabled={!!note.locked}
                        aria-label={`Delete file ${fileTitle(note)}`}
                        title={note.locked ? "Locked sticky — unlock on the board to delete" : "Delete file"}
                        className="rounded-full p-1.5 text-slate-400 transition hover:bg-red-100 hover:text-red-600 disabled:opacity-40"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <span className="text-xs text-slate-400">{note.date ?? ""}</span>
                    {ref && (
                      <a
                        href={ref.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                      >
                        Open <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function WatchView({
  notes,
  onBack,
  onOpen,
  onAddLink,
  onUploadScreenshots,
  uploading,
}: {
  notes: BoardNoteLike[];
  onBack: () => void;
  onOpen: (note: BoardNoteLike) => void;
  onAddLink: (url: string) => void;
  onUploadScreenshots: (files: File[]) => void;
  uploading: boolean;
}) {
  const videos = watchNotes(notes);
  const shotInputRef = useRef<HTMLInputElement>(null);

  function handleShots(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files ? [...event.target.files] : [];
    event.target.value = "";
    if (picked.length)
      onUploadScreenshots(picked);
  }

  function handleAddLink() {
    const url = window.prompt("Paste a YouTube link to save:");
    if (url?.trim())
      onAddLink(url.trim());
  }

  return (
    <section aria-label="Watch">
      <AppViewHeader
        title="YouTube · Watch"
        subtitle="Saved video links, uploaded videos, screenshots and voice notes — tap a tile to open it."
        onBack={onBack}
        actions={
          <>
            <button type="button" onClick={handleAddLink} disabled={uploading} className={actionButtonClass}>
              <Link2 className="size-4" aria-hidden="true" /> Add link
            </button>
            <button type="button" onClick={() => shotInputRef.current?.click()} disabled={uploading} className={actionButtonClass}>
              <ImagePlus className="size-4" aria-hidden="true" /> {uploading ? "Uploading…" : "Add screenshot"}
            </button>
            <button type="button" onClick={handleAddLink} disabled={uploading} className={primaryButtonClass}>
              <Plus className="size-4" aria-hidden="true" /> Add new
            </button>
            <input
              ref={shotInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              aria-label="Choose screenshots to add"
              onChange={handleShots}
            />
          </>
        }
      />
      {videos.length === 0 ? (
        <EmptyState>
          Nothing to watch yet — use “Add new” to save a YouTube link, upload a screenshot, or attach a video or voice note to a sticky.
        </EmptyState>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((note) => {
            const youtubeId = youtubeIdFromText(note.text);
            const ref = parseDriveFileRef(note.text);
            const imageSrc = note.image_url || "";
            return (
              <button key={note.client_key} type="button" onClick={() => onOpen(note)} className="group text-left">
                <span className="relative block aspect-video overflow-hidden rounded-2xl bg-slate-900">
                  {youtubeId ? (
                    <img
                      src={`https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : ref?.category === "video" ? (
                    <video src={ref.url} preload="metadata" muted playsInline className="h-full w-full object-contain" />
                  ) : imageSrc ? (
                    <img src={imageSrc} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-center justify-center text-slate-500">
                      <Mic className="size-12" aria-hidden="true" />
                    </span>
                  )}
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex size-12 items-center justify-center rounded-full bg-black/55 text-white transition group-hover:bg-red-600/90">
                      <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />
                    </span>
                  </span>
                </span>
                <span className="mt-2 block truncate text-sm font-medium text-slate-900">
                  {youtubeId ? watchTitle(note) : fileTitle(note)}
                </span>
                <span className="text-xs text-slate-500">
                  <MediaBadge note={note} /> {note.date ? `· ${note.date}` : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function MessagesView({
  notes,
  selectedKeys,
  onToggleKey,
  onOpen,
  onToggleTask,
  onAddNew,
  onScreenshot,
  busy = false,
  onBack,
}: {
  notes: BoardNoteLike[];
  selectedKeys: string[];
  onToggleKey: (key: string) => void;
  onOpen: (note: BoardNoteLike) => void;
  onToggleTask: (note: BoardNoteLike) => void;
  onAddNew: () => void;
  onScreenshot: () => void;
  busy?: boolean;
  onBack: () => void;
}) {
  return (
    <section aria-label="Messages">
      <AppViewHeader
        title="Messages"
        subtitle="All your stickies as messages — tap one to read it, or screenshot the important ones."
        onBack={onBack}
        actions={
          <>
            <button type="button" onClick={onScreenshot} disabled={busy} className={actionButtonClass}>
              <Camera className="size-4" aria-hidden="true" /> Screenshot
            </button>
            <button type="button" onClick={onAddNew} className={primaryButtonClass}>
              <Plus className="size-4" aria-hidden="true" /> Add new
            </button>
          </>
        }
      />
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {notes.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            No messages match. Clear the search or pick another page above — or use “Add new” to write one.
          </p>
        ) : (
          notes.map((note) => (
            <StickyRow
              key={note.client_key}
              note={note}
              selected={selectedKeys.includes(note.client_key)}
              onToggle={() => onToggleKey(note.client_key)}
              onOpen={() => onOpen(note)}
              onToggleTask={(n) => onToggleTask(n)}
            />
          ))
        )}
      </div>
    </section>
  );
}

export function PagesChipsRow({
  pages,
  activePageId,
  onSelectPage,
}: {
  pages: BoardPage[];
  activePageId: string | null;
  onSelectPage: (pageId: string | null) => void;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2" aria-label="Board pages">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Page</span>
      <button
        type="button"
        onClick={() => onSelectPage(null)}
        aria-pressed={activePageId === null}
        className={pageChipClass(activePageId === null)}
      >
        <LayoutGrid className="size-4" aria-hidden="true" /> All pages
      </button>
      {pages.map((page) => (
        <button
          key={page.id}
          type="button"
          onClick={() => onSelectPage(page.id)}
          aria-pressed={activePageId === page.id}
          className={pageChipClass(activePageId === page.id)}
        >
          {page.name}
        </button>
      ))}
      {activePageId && (
        <a
          href={`/board?page=${activePageId}`}
          className="ml-1 text-sm font-medium text-blue-700 hover:underline"
        >
          Open page on board ↗
        </a>
      )}
    </div>
  );
}
