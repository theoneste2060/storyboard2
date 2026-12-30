import { useEffect, useRef, useState, type FormEvent } from "react";
import { Captions, ExternalLink, FileText, Mic, PenLine, ScanText, Tag, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardNoteLike, DriveFileRef } from "@/lib/dashboard";
import { parseMediaText, type MediaTextKind } from "@/lib/media-text";
import { ocrImageText } from "@/lib/ocr";
import { transcribeAudioBlob } from "@/lib/whisper";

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
export function MediaTextEditor({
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
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperStage, setWhisperStage] = useState<string | null>(null);
  const [whisperError, setWhisperError] = useState<string | null>(null);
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
  async function runTranscribe() {
    if (whisperBusy || !note.audio_url) return;
    setWhisperBusy(true);
    setWhisperError(null);
    setWhisperStage("Loading speech model…");
    try {
      const audioResponse = await fetch(note.audio_url);
      if (!audioResponse.ok) throw new Error("Couldn't load the voice note audio.");
      const blob = await audioResponse.blob();
      const text = await transcribeAudioBlob(blob, setWhisperStage);
      setDraft((prev) => (prev.trim() ? `${prev.trimEnd()}\n${text}` : text));
    } catch (err) {
      setWhisperError(err instanceof Error ? err.message : "Transcription failed — type it manually below.");
    } finally {
      setWhisperBusy(false);
      setWhisperStage(null);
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
          ? "Transcribe it automatically on-device, or type, paste, or dictate what the voice note says. It is saved on the sticky and matched by search (here, on the board, and in Ctrl+K)."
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
        {isTranscript && note.audio_url && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={whisperBusy || busy}
            title="Transcribe this voice note automatically (on-device Whisper)"
            onClick={() => void runTranscribe()}
          >
            <Captions className="size-4" aria-hidden="true" /> {whisperBusy ? "Transcribing…" : "Transcribe voice"}
          </Button>
        )}
        {ocrError && <span className="text-xs font-medium text-red-600">{ocrError}</span>}
        {whisperError && <span className="text-xs font-medium text-red-600">{whisperError}</span>}
        {whisperBusy && whisperStage && <span className="text-xs text-slate-500">{whisperStage}</span>}
        {listening && <span className="text-xs font-medium text-red-600">Listening\u2026 speak now</span>}
        {!dictationSupported && !listening && (
          <span className="text-xs text-slate-400">Dictation unavailable here \u2014 type or paste instead</span>
        )}
      </div>
    </div>
  );
}
