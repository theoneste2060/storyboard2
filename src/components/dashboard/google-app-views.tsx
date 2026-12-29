import { ArrowLeft, FileText, Image as ImageIcon, Mic, PenLine, Play } from "lucide-react";

import {
  contactGroups,
  mediaFileNotes,
  noteHasAudio,
  noteHasDrawing,
  noteHasImage,
  noteTitle,
  watchNotes,
  type BoardNoteLike,
} from "@/lib/dashboard";

/**
 * Google-app-style sections for the floating dock, all over real board data:
 * Drive-like Files (media library), YouTube-like Watch (theater grid),
 * Contacts-like directory derived from #hashtag labels. Messages is the
 * dashboard inbox itself; Calendar is the board calendar view.
 */

function mediaSrc(note: BoardNoteLike): string {
  return note.image_url || note.drawing_url || "";
}

function MediaBadge({ note }: { note: BoardNoteLike }) {
  if (noteHasImage(note))
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
        <ImageIcon className="size-3.5" aria-hidden="true" /> Image
      </span>
    );
  if (noteHasDrawing(note))
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
        <PenLine className="size-3.5" aria-hidden="true" /> Drawing
      </span>
    );
  if (noteHasAudio(note))
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
        <Mic className="size-3.5" aria-hidden="true" /> Voice note
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
      <FileText className="size-3.5" aria-hidden="true" /> Sticky
    </span>
  );
}

function AppViewHeader({
  title,
  subtitle,
  onBack,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
}) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to all stickies"
        className="mt-0.5 rounded-full p-2 text-slate-600 hover:bg-slate-200/70"
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </button>
      <div>
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-600">{subtitle}</p>
      </div>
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

export function FilesView({
  notes,
  onBack,
  onOpen,
}: {
  notes: BoardNoteLike[];
  onBack: () => void;
  onOpen: (note: BoardNoteLike) => void;
}) {
  const files = mediaFileNotes(notes);
  return (
    <section aria-label="Files">
      <AppViewHeader
        title="Drive · Files"
        subtitle="Every sticky with an image, drawing or voice note — your Scylla media library."
        onBack={onBack}
      />
      {files.length === 0 ? (
        <EmptyState>No files yet — add an image, drawing or voice note to a sticky and it appears here.</EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {files.map((note) => (
            <button
              key={note.client_key}
              type="button"
              onClick={() => onOpen(note)}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:shadow-md"
            >
              {mediaSrc(note) && noteHasImage(note) ? (
                <img src={mediaSrc(note)} alt="" className="h-36 w-full object-cover" />
              ) : mediaSrc(note) ? (
                <img src={mediaSrc(note)} alt="" className="h-36 w-full bg-slate-50 object-contain" />
              ) : (
                <span className="flex h-36 items-center justify-center bg-slate-50 text-slate-400">
                  <Mic className="size-10" aria-hidden="true" />
                </span>
              )}
              <span className="block px-3.5 py-3">
                <span className="block truncate text-sm font-medium text-slate-900">{noteTitle(note)}</span>
                <span className="mt-1 flex items-center justify-between">
                  <MediaBadge note={note} />
                  <span className="text-xs text-slate-400">{note.date ?? ""}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function WatchView({
  notes,
  onBack,
  onOpen,
}: {
  notes: BoardNoteLike[];
  onBack: () => void;
  onOpen: (note: BoardNoteLike) => void;
}) {
  const videos = watchNotes(notes);
  return (
    <section aria-label="Watch">
      <AppViewHeader
        title="YouTube · Watch"
        subtitle="Image and voice stickies in a theater grid — tap a tile to open it."
        onBack={onBack}
      />
      {videos.length === 0 ? (
        <EmptyState>Nothing to watch yet — stickies with images or voice notes appear here.</EmptyState>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {videos.map((note) => (
            <button
              key={note.client_key}
              type="button"
              onClick={() => onOpen(note)}
              className="group text-left"
            >
              <span className="relative block aspect-video overflow-hidden rounded-2xl bg-slate-900">
                {mediaSrc(note) ? (
                  <img src={mediaSrc(note)} alt="" className="h-full w-full object-cover" />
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
              <span className="mt-2 block truncate text-sm font-medium text-slate-900">{noteTitle(note)}</span>
              <span className="text-xs text-slate-500">
                <MediaBadge note={note} /> {note.date ? `· ${note.date}` : ""}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function ContactsView({
  notes,
  onBack,
  onTag,
}: {
  notes: BoardNoteLike[];
  onBack: () => void;
  onTag: (tag: string) => void;
}) {
  const groups = contactGroups(notes);
  return (
    <section aria-label="Contacts">
      <AppViewHeader
        title="Contacts"
        subtitle="Your people & topics, gathered from #hashtags in your stickies — tap one to filter the inbox."
        onBack={onBack}
      />
      {groups.length === 0 ? (
        <EmptyState>No contacts yet — add #hashtags (like #work or #family) to sticky text and they appear here as contacts.</EmptyState>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {groups.map((group) => (
            <button
              key={group.tag}
              type="button"
              onClick={() => onTag(group.tag)}
              className="flex w-full items-center gap-4 border-b border-slate-100 px-4 py-3.5 text-left last:border-b-0 hover:bg-slate-50"
            >
              <span
                aria-hidden="true"
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#d3e3fd] text-base font-semibold text-blue-900"
              >
                {(group.tag.replace("#", "")[0] ?? "#").toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-slate-900">{group.tag}</span>
                <span className="block truncate text-sm text-slate-500">
                  {group.titles.join(" · ") || "No stickies"}
                </span>
              </span>
              <span className="ml-auto shrink-0 text-xs text-slate-500">
                {group.count} {group.count === 1 ? "sticky" : "stickies"}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
