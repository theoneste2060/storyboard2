import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  FileText,
  FileArchive,
  ExternalLink,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowUpRight,
  Copy,
  Image as ImageIcon,
  Lock,
  Mic,
  PenLine,
  Repeat,
  ScanText,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ocrImageText } from "@/lib/ocr";
import { PdfBlock, TagsEditor, TitleEditor } from "@/components/dashboard/reading-extras";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  STICKY_PALETTE,
  isArchivedNote,
  isImportantNote,
  stripArchivedMarker,
  noteHasAudio,
  parseDriveFileRef,
  youtubeIdFromText,
  noteHasDrawing,
  noteHasImage,
  noteSnippet,
  noteTitle,
  localDateString,
  parseTaskDue,
  parseTaskNote,
  hasMediaText,
  mediaTextKindForNote,
  parseMediaText,
  stripMediaTextBlock,
  type BoardNoteLike,
  type MediaTextKind,
} from "@/lib/dashboard";
import { nextRecurrenceDate, parseRecurrence, recurrenceLabel } from "@/lib/recurrence";


/** Minimal Web Speech dictation surface (typed locally; no lib-dom dependency). */
interface DictationAlternative {
  transcript: string;
}
interface DictationResultItem {
  isFinal: boolean;
  0: DictationAlternative;
}
interface DictationEventLike {
  resultIndex?: number;
  results: ArrayLike<DictationResultItem>;
}
interface DictationRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  addEventListener: (type: "result" | "error" | "end", listener: (event: DictationEventLike) => void) => void;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => DictationRecognition;
    webkitSpeechRecognition?: new () => DictationRecognition;
  }
}

/** Transcript / image-text editor: the searchable words behind a media sticky. */
function MediaTextEditor({
  note,
  kind,
  busy,
  onSave,
}: {
  note: BoardNoteLike;
  kind: MediaTextKind;
  busy: boolean;
  onSave: (kind: MediaTextKind, text: string) => void;
}) {
  const [draft, setDraft] = useState(() => parseMediaText(note)?.text ?? "");
  const [listening, setListening] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const recognitionRef = useRef<DictationRecognition | null>(null);
  const [dictationSupported] = useState(
    () => typeof window !== "undefined" && Boolean(window.SpeechRecognition ?? window.webkitSpeechRecognition),
  );
  useEffect(
    () => () => {
      recognitionRef.current?.stop();
    },
    [],
  );
  const isTranscript = kind === "transcript";
  const stopDictation = () => recognitionRef.current?.stop();
  async function runOcr() {
    if (ocrBusy || !note.image_url) return;
    setOcrBusy(true);
    setOcrError(null);
    try {
      const text = await ocrImageText(note.image_url);
      if (text) setDraft((prev) => (prev.trim() ? `${prev.trimEnd()}\n${text}` : text));
      else setOcrError("OCR found no text in this image — type it manually below.");
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : "OCR failed. Type the text manually below.");
    } finally {
      setOcrBusy(false);
    }
  }
  const startDictation = () => {
    const Ctor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Ctor) return;
    const recognition = new Ctor();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.addEventListener("result", (event) => {
      const parts: string[] = [];
      for (let i = event.resultIndex ?? 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        if (result?.isFinal) parts.push(result[0]?.transcript ?? "");
      }
      const spoken = parts.join(" ").trim();
      if (spoken) setDraft((prev) => (prev.trim() ? `${prev.trimEnd()} ${spoken}` : spoken));
    });
    recognition.addEventListener("error", () => setListening(false));
    recognition.addEventListener("end", () => setListening(false));
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };
  return (
    <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">
        {isTranscript ? "Transcript \u2014 search finds these words" : "Text in image \u2014 search finds these words"}
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        {isTranscript
          ? "Type, paste, or dictate what the voice note says. It is saved on the sticky and matched by search (here, on the board, and in Ctrl+K)."
          : "Type, dictate, or OCR the words shown in this screenshot/photo. They are saved on the sticky and matched by search (here, on the board, and in Ctrl+K)."}
      </p>
      <label htmlFor="mediaTextInput" className="sr-only">
        {isTranscript ? "Voice note transcript" : "Text shown in image"}
      </label>
      <textarea
        id="mediaTextInput"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={4}
        placeholder={
          isTranscript
            ? "What does the voice note say? e.g. Call the Kilanja office on Friday about the permits"
            : "What text is visible? e.g. Invoice 1042 \u2014 due 2027-01-15 \u2014 total 45,000 RWF"
        }
        className="mt-3 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => onSave(kind, draft)}>
          {isTranscript ? "Save transcript" : "Save image text"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!dictationSupported}
          title={dictationSupported ? "Speak and your words fill the box" : "Dictation is not available in this browser"}
          onClick={() => (listening ? stopDictation() : startDictation())}
        >
          <Mic className="size-4" aria-hidden="true" /> {listening ? "Stop dictation" : "Dictate"}
        </Button>
        {!isTranscript && note.image_url && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={ocrBusy || busy}
            title="Read the text in this image automatically (on-device OCR)"
            onClick={() => void runOcr()}
          >
            <ScanText className="size-4" aria-hidden="true" /> {ocrBusy ? "OCR reading…" : "OCR this image"}
          </Button>
        )}
        {ocrError && <span className="text-xs font-medium text-red-600">{ocrError}</span>}
        {listening && <span className="text-xs font-medium text-red-600">Listening\u2026 speak now</span>}
        {!dictationSupported && !listening && (
          <span className="text-xs text-slate-400">Dictation unavailable here \u2014 type or paste instead</span>
        )}
      </div>
    </div>
  );
}

/** One Gmail-style message row (a sticky in list form). */
export function StickyRow({
  note,
  selected,
  onToggle,
  onOpen,
  onToggleTask,
}: {
  note: BoardNoteLike;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onToggleTask?: (note: BoardNoteLike) => void;
}) {
  const title = noteTitle(note);
  const task = parseTaskNote(note);
  const due = task && !task.done ? parseTaskDue(note) : null;
  const recurrence = task ? parseRecurrence(note.text ?? "") : null;
  const today = localDateString();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-2.5 last:border-b-0 hover:bg-slate-50 sm:px-4"
    >
      <input
        type="checkbox"
        checked={selected}
        onClick={(event) => event.stopPropagation()}
        onChange={onToggle}
        aria-label={`Select sticky ${title}`}
        className="size-4 shrink-0 accent-blue-600"
      />
      {task && onToggleTask && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleTask(note);
          }}
          aria-label={task.done ? `Reopen task ${title}` : `Mark task done ${title}`}
          title={task.done ? "Reopen task" : "Mark task done"}
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-full border-2 text-xs font-bold",
            task.done
              ? "border-emerald-600 bg-emerald-600 text-white"
              : "border-slate-400 bg-white text-transparent hover:border-emerald-600",
          )}
        >
          ✓
        </button>
      )}
      {isImportantNote(note) && (
        <span className="shrink-0 text-base leading-none text-amber-500" title="Important" aria-label="Important">
          ★
        </span>
      )}
      {isArchivedNote(note) && (
        <span className="shrink-0 text-slate-400" title="Archived" aria-label="Archived">
          <Archive className="size-4" aria-hidden="true" />
        </span>
      )}
      <span
        aria-hidden="true"
        className="grid size-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-slate-700"
        style={{ backgroundColor: note.color ?? "#fff3a6" }}
      >
        {title.charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] text-slate-800">
          <span className="font-semibold">{title}</span>
          {note.locked && (
            <Lock className="mb-0.5 ml-2 inline size-3.5 text-slate-500" aria-label="Locked" />
          )}
          {due && (
            <span
              className={cn(
                "ml-2 inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                due < today ? "bg-red-100 text-red-700" : due === today ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600",
              )}
            >
              {due < today ? `Overdue ${due.slice(5)}` : due === today ? "Due today" : `Due ${due.slice(5)}`}
            </span>
          )}
          {recurrence && (
            <span
              className="ml-1 inline-flex shrink-0 items-center text-slate-400"
              title={`Repeats ${recurrenceLabel(recurrence)}`}
              aria-label={`Repeats ${recurrenceLabel(recurrence)}`}
            >
              <Repeat className="size-3.5" aria-hidden="true" />
            </span>
          )}
          {hasMediaText(note) && (
            <span
              className="ml-1 inline-flex shrink-0 items-center text-slate-400"
              title="Has searchable transcript / image text"
              aria-label="Has searchable transcript or image text"
            >
              <Search className="size-3.5" aria-hidden="true" />
            </span>
          )}
          <span className="text-slate-500"> - {noteSnippet(note)}</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-slate-400">
        {noteHasImage(note) && <ImageIcon className="size-4" aria-label="Has image" />}
        {noteHasDrawing(note) && <PenLine className="size-4" aria-label="Has drawing" />}
        {noteHasAudio(note) && <Mic className="size-4" aria-label="Has voice note" />}
      </span>
      <span className="hidden w-24 shrink-0 text-right text-xs text-slate-500 sm:block">
        {note.date ?? ""}
      </span>
    </div>
  );
}

/** Thread/reading view for one sticky (JMail message view analog). */
export function ReadingView({
  note,
  busy,
  onBack,
  onDuplicate,
  onDelete,
  onToggleTask,
  onToggleImportant,
  onToggleArchived,
  onSaveMediaText,
  onSaveTitle,
  onAssignTag,
  onRemoveTag,
  onAddAnnotation,
}: {
  note: BoardNoteLike;
  busy: boolean;
  onBack: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggleTask?: (note: BoardNoteLike) => void;
  onToggleImportant?: (note: BoardNoteLike) => void;
  onToggleArchived?: (note: BoardNoteLike) => void;
  onSaveMediaText?: (kind: MediaTextKind, text: string) => void;
  onSaveTitle?: (title: string) => void;
  onAssignTag?: (tag: string) => void;
  onRemoveTag?: (tag: string) => void;
  onAddAnnotation?: (text: string) => void;
}) {
  const task = parseTaskNote(note);
  const taskDue = task ? parseTaskDue(note) : null;
  const recurrence = task ? parseRecurrence(note.text ?? "") : null;
  const todayIso = localDateString();
  const displayText = stripArchivedMarker(stripMediaTextBlock(
    (note.text ?? "")
      .split("\n")
      .filter((line) => !line.trim().toLowerCase().startsWith("drive-file:"))
      .join("\n"),
  )).trim();
  const youtubeId = youtubeIdFromText(note.text);
  const driveRef = parseDriveFileRef(note.text);
  const mediaKind = parseMediaText(note)?.kind ?? mediaTextKindForNote(note);
  const fileLabel =
    (note.text ?? "")
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line && !line.toLowerCase().startsWith("drive-file:")) || "Drive file";
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="rounded-full p-2 text-slate-700 hover:bg-slate-200/70"
          aria-label="Back to all stickies"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        {task && onToggleTask && (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onToggleTask(note)}>
            {task.done ? "Reopen task" : "Mark done ✓"}
          </Button>
        )}
        {onToggleImportant && (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onToggleImportant(note)}>
            {isImportantNote(note) ? "★ Important" : "☆ Mark important"}
          </Button>
        )}
        {onToggleArchived && (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onToggleArchived(note)}>
            {isArchivedNote(note) ? <ArchiveRestore className="size-4" aria-hidden="true" /> : <Archive className="size-4" aria-hidden="true" />}
            {isArchivedNote(note) ? "Unarchive" : "Archive"}
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onDuplicate}>
          <Copy className="size-4" aria-hidden="true" /> Duplicate
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onDelete}>
          <Trash2 className="size-4" aria-hidden="true" /> Delete
        </Button>
        <a
          href="/board"
          className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline"
        >
          Open on board <ArrowUpRight className="size-4" aria-hidden="true" />
        </a>
      </div>

      <h1 className="text-2xl font-semibold leading-snug text-slate-900">{noteTitle(note)}</h1>
      {note.title !== undefined && onSaveTitle && (
        <TitleEditor key={note.client_key} note={note} busy={busy} onSaveTitle={onSaveTitle} />
      )}
      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full text-xs font-bold text-slate-700"
          style={{ backgroundColor: note.color ?? "#fff3a6" }}
        >
          {noteTitle(note).charAt(0).toUpperCase()}
        </span>
        Scylla · Private board
        <span className="text-slate-400">·</span>
        {note.date ? `Created ${note.date}` : "No date"}
        {note.locked && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
            <Lock className="size-3" aria-hidden="true" /> Locked
          </span>
        )}
      </p>
      {note.tags !== undefined && (onAssignTag || onRemoveTag) && (
        <TagsEditor note={note} busy={busy} onAssignTag={onAssignTag} onRemoveTag={onRemoveTag} />
      )}
      {task && (taskDue || recurrence) && (
        <p className="mt-1 text-sm text-slate-600">
          {taskDue && (
            <>
              Due <strong>{taskDue}</strong>
              {taskDue < todayIso ? " · overdue" : taskDue === todayIso ? " · today" : ""}
            </>
          )}
          {recurrence && (
            <>
              {taskDue ? " · " : ""}Repeats <strong>{recurrenceLabel(recurrence)}</strong>
              {!task.done && ` → next ${nextRecurrenceDate(taskDue ?? todayIso, recurrence, todayIso)}`}
              {!task.done && taskDue ? " · completing spawns the next occurrence" : ""}
            </>
          )}
        </p>
      )}


      <div
        className="mt-4 rounded-2xl p-5 text-slate-800 shadow-sm"
        style={{ backgroundColor: note.color ?? "#fff3a6" }}
      >
        {displayText && (
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed" style={{ textAlign: note.align === "center" || note.align === "right" ? note.align : "left" }}>{displayText}</p>
        )}
        {youtubeId && (
          <iframe
            src={`https://www.youtube.com/embed/${youtubeId}`}
            title="YouTube video"
            className="mt-4 aspect-video w-full rounded-lg"
            allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
            sandbox="allow-scripts allow-presentation"
            allowFullScreen
          />
        )}
        {driveRef &&
          (driveRef.category === "video" ? (
            <video src={driveRef.url} controls className="mt-4 max-h-[420px] w-full rounded-lg bg-black" />
          ) : driveRef.mime === "application/pdf" || fileLabel.toLowerCase().endsWith(".pdf") ? (
            <PdfBlock driveRef={driveRef} fileLabel={fileLabel} displayText={displayText} busy={busy} onAddAnnotation={onAddAnnotation} />
          ) : (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-white/70 px-4 py-3">
              {driveRef.category === "archive" ? (
                <FileArchive className="size-8 shrink-0 text-slate-600" aria-hidden="true" />
              ) : (
                <FileText className="size-8 shrink-0 text-slate-600" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-900">{fileLabel}</span>
                <span className="text-xs capitalize text-slate-500">{driveRef.category} · Scylla Drive</span>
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
          ))}
        {note.image_url && (
          <img src={note.image_url} alt="Sticky attachment" className="mt-4 max-h-[420px] w-full rounded-lg object-contain" />
        )}
        {note.drawing_url && (
          <img src={note.drawing_url} alt="Sticky drawing" className="mt-4 max-h-[420px] w-full rounded-lg object-contain" />
        )}
        {note.audio_url && <audio src={note.audio_url} controls className="mt-4 w-full" />}
      </div>
      {mediaKind && onSaveMediaText && (
        <MediaTextEditor note={note} kind={mediaKind} busy={busy} onSave={onSaveMediaText} />
      )}
    </div>
  );
}

/** Gmail-style bottom-right compose window for quick capture. */
export function ComposeCard({
  text,
  color,
  busy,
  notice,
  onTextChange,
  onColorChange,
  onClose,
  onSubmit,
}: {
  text: string;
  color: string;
  busy: boolean;
  notice: string | null;
  onTextChange: (value: string) => void;
  onColorChange: (color: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="fixed bottom-16 right-3 z-[60] w-[calc(100vw-1.5rem)] max-w-[440px] overflow-hidden rounded-t-2xl border border-slate-300 bg-white shadow-2xl sm:right-6 md:bottom-6">
      <div className="flex items-center justify-between bg-[#f2f6fc] px-4 py-2.5">
        <p className="text-sm font-medium text-slate-800">New sticky</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close compose"
          className="rounded-full p-1 text-slate-600 hover:bg-slate-200"
        >
          <X className="size-4.5" aria-hidden="true" />
        </button>
      </div>
      <form onSubmit={onSubmit} className="space-y-3 p-4">
        <label htmlFor="composeText" className="sr-only">New sticky text</label>
        <textarea
          id="composeText"
          autoFocus
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          rows={5}
          placeholder="Write a sticky… e.g. Call about the invoice on Friday"
          className="w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
        />
        <div className="flex items-center gap-2" role="radiogroup" aria-label="Sticky colour">
          {STICKY_PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={`Colour ${c}`}
              onClick={() => onColorChange(c)}
              className={cn("size-6 rounded-full border border-slate-300", color === c && "ring-2 ring-blue-600 ring-offset-1")}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy || !text.trim()}>
            {busy ? "Saving…" : "Stick it"}
          </Button>
          <span className="text-xs text-slate-500">Saves to your visual board</span>
        </div>
        {notice && <p role="status" className="text-xs text-slate-500">{notice}</p>}
      </form>
    </div>
  );
}
