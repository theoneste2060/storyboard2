import { useState, type FormEvent } from "react";
import { ExternalLink, FileText, PenLine, Tag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardNoteLike, DriveFileRef } from "@/lib/dashboard";

/**
 * Reading-view extras shown only when the backend provides the fields
 * (SQLite fallback today): explicit title editor, proper-tags editor, and
 * the inline PDF viewer with 📝 annotations saved on the sticky.
 */

export function TitleEditor({
  note,
  busy,
  onSaveTitle,
}: {
  note: BoardNoteLike;
  busy: boolean;
  onSaveTitle: (title: string) => void;
}) {
  const [draft, setDraft] = useState(note.title ?? "");
  function submit(event: FormEvent) {
    event.preventDefault();
    onSaveTitle(draft);
  }
  return (
    <form onSubmit={submit} className="mt-2 flex max-w-md items-center gap-2">
      <label htmlFor="noteTitleInput" className="sr-only">
        Sticky title
      </label>
      <input
        id="noteTitleInput"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={200}
        placeholder="Add an explicit title…"
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
      />
      <Button type="submit" size="sm" variant="outline" disabled={busy}>
        Save title
      </Button>
    </form>
  );
}

export function TagsEditor({
  note,
  busy,
  onAssignTag,
  onRemoveTag,
}: {
  note: BoardNoteLike;
  busy: boolean;
  onAssignTag?: ((tag: string) => void) | undefined;
  onRemoveTag?: ((tag: string) => void) | undefined;
}) {
  const [draft, setDraft] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    const tag = draft.trim();
    if (!tag || !onAssignTag) return;
    onAssignTag(tag);
    setDraft("");
  }
  const tags = note.tags ?? [];
  return (
    <div className="mt-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <Tag className="size-3.5" aria-hidden="true" /> Tags
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-full bg-[#d3e3fd] py-1 pl-3 pr-1.5 text-sm font-medium text-blue-900"
          >
            {tag}
            {onRemoveTag && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onRemoveTag(tag)}
                aria-label={`Remove tag ${tag}`}
                className="rounded-full p-0.5 hover:bg-white/70 disabled:opacity-50"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
        {tags.length === 0 && <span className="text-sm text-slate-400">No tags yet</span>}
      </div>
      {onAssignTag && (
        <form onSubmit={submit} className="mt-2 flex max-w-xs items-center gap-2">
          <label htmlFor="tagInput" className="sr-only">
            New tag
          </label>
          <input
            id="tagInput"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={40}
            placeholder="Add a tag…"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          <Button type="submit" size="sm" variant="outline" disabled={busy || !draft.trim()}>
            Add
          </Button>
        </form>
      )}
    </div>
  );
}

export function PdfBlock({
  driveRef,
  fileLabel,
  displayText,
  busy,
  onAddAnnotation,
}: {
  driveRef: DriveFileRef;
  fileLabel: string;
  displayText: string;
  busy: boolean;
  onAddAnnotation?: ((text: string) => void) | undefined;
}) {
  const [draft, setDraft] = useState("");
  const annotations = displayText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("📝"))
    .map((line) => line.replace(/^📝\s*/, ""));
  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !onAddAnnotation) return;
    onAddAnnotation(text);
    setDraft("");
  }
  return (
    <div className="mt-4">
      <div className="flex items-center gap-3 rounded-xl bg-white/70 px-4 py-3">
        <FileText className="size-8 shrink-0 text-slate-600" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-900">{fileLabel}</span>
          <span className="text-xs text-slate-500">PDF document · Scylla Drive</span>
        </span>
        <a
          href={driveRef.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#0b57d0] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#0842a3]"
        >
          Open <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      </div>
      <embed
        src={`${driveRef.url}#toolbar=1`}
        type="application/pdf"
        title={`PDF: ${fileLabel}`}
        className={cn("mt-3 h-[65vh] w-full rounded-lg bg-white shadow-sm")}
      />
      {onAddAnnotation && (
        <div className="mt-4 rounded-xl bg-white/70 p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <PenLine className="size-4" aria-hidden="true" /> Annotations
          </p>
          {annotations.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {annotations.map((text, i) => (
                <li key={`${text}-${i}`}>{text}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-slate-500">No annotations yet — notes you add are saved on this sticky.</p>
          )}
          <form onSubmit={submit} className="mt-3 flex items-center gap-2">
            <label htmlFor="annotationInput" className="sr-only">
              New annotation
            </label>
            <input
              id="annotationInput"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={500}
              placeholder="Annotate this document…"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
            <Button type="submit" size="sm" disabled={busy || !draft.trim()}>
              Add
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
