import { useRef, useState } from "react";
import { ArrowLeft, Loader2, Sparkles } from "lucide-react";
import { noteTitle, type BoardNoteLike } from "@/lib/dashboard";
import {
  keywordRank,
  noteSearchText,
  packContext,
  rankByVector,
  sanitizeQuestion,
  textHash,
  type AssistantContextNote,
  type ScoredKey,
} from "@/lib/assistant";

/**
 * "Ask my board" — questions over all stickies. Ranking happens on-device
 * (Transformers.js embeddings, cached per note by content hash); only the
 * top matches are sent to /api/assistant for a written answer, so without a
 * server API key the view still works as instant semantic search.
 */

type Props = {
  notes: BoardNoteLike[];
  onBack: () => void;
  onOpenNote: (note: BoardNoteLike) => void;
};

type Source = { note: BoardNoteLike; score: number };
type CachedVector = { hash: string; vector: number[] };

const SUGGESTIONS = [
  "What did I spend on the car repair?",
  "Summarize my trip notes",
  "Which stickies mention the budget?",
];

async function ensureEmbeddings(
  notes: BoardNoteLike[],
  cache: Map<string, CachedVector>,
  onProgress: (message: string) => void,
): Promise<void> {
  const texts = notes.map((note) => noteSearchText(note));
  const missing: { key: string; hash: string; text: string }[] = [];
  notes.forEach((note, index) => {
    const text = texts[index] ?? "";
    if (!text) return;
    const hash = textHash(text);
    if (cache.get(note.client_key)?.hash !== hash) {
      missing.push({ key: note.client_key, hash, text });
    }
  });
  if (missing.length === 0) return;
  const { embedTexts } = await import("@/lib/assistant-embed");
  const BATCH = 16;
  for (let start = 0; start < missing.length; start += BATCH) {
    const batch = missing.slice(start, start + BATCH);
    onProgress(
      start === 0
        ? "Preparing semantic search…"
        : `Embedding stickies… ${start}/${missing.length}`,
    );
    const vectors = await embedTexts(
      batch.map((entry) => entry.text),
      start === 0 ? onProgress : undefined,
    );
    batch.forEach((entry, i) => {
      const vector = vectors[i];
      if (vector) cache.set(entry.key, { hash: entry.hash, vector });
    });
  }
  onProgress(`Embedded ${missing.length} stickies ✓`);
}

function stringField(value: unknown, key: string): string {
  if (!value || typeof value !== "object") return "";
  const field = Reflect.get(value, key);
  return typeof field === "string" ? field : "";
}

async function fetchAnswer(
  question: string,
  context: AssistantContextNote[],
): Promise<{ answer: string | null; caption: string | null; notice: string | null }> {
  try {
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, context }),
    });
    const raw: unknown = await response.json().catch(() => null);
    const answerText = stringField(raw, "answer");
    if (answerText.trim()) {
      const provider = stringField(raw, "provider");
      const model = stringField(raw, "model");
      const via = provider ? ` via ${provider}${model ? ` · ${model}` : ""}` : "";
      return { answer: answerText, caption: via || null, notice: null };
    }
    if (stringField(raw, "mode") === "search-only") {
      return {
        answer: null,
        caption: null,
        notice:
          "Showing the closest stickies. Add a free AI API key (Groq, Gemini or OpenRouter) on the server to get written answers.",
      };
    }
    const errorText = stringField(raw, "error");
    return {
      answer: null,
      caption: null,
      notice: errorText || "AI answer unavailable right now — here are the closest stickies.",
    };
  } catch {
    return {
      answer: null,
      caption: null,
      notice: "Couldn't reach the assistant service — here are the closest stickies.",
    };
  }
}

function toSources(notes: BoardNoteLike[], ranked: ScoredKey[]): Source[] {
  const byKey = new Map(notes.map((note) => [note.client_key, note]));
  const sources: Source[] = [];
  for (const entry of ranked) {
    const note = byKey.get(entry.key);
    if (note) sources.push({ note, score: entry.score });
  }
  return sources;
}

export function AssistantView({ notes, onBack, onOpenNote }: Props) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [asked, setAsked] = useState(false);
  const cacheRef = useRef(new Map<string, CachedVector>());

  async function ask(raw?: string): Promise<void> {
    const cleaned = sanitizeQuestion(raw ?? question);
    if (!cleaned || busy) return;
    if (raw !== undefined) setQuestion(raw);
    setBusy(true);
    setAsked(true);
    setAnswer(null);
    setCaption(null);
    setNotice(null);
    setSources([]);
    setStage("Preparing semantic search…");
    try {
      const { embedText } = await import("@/lib/assistant-embed");
      await ensureEmbeddings(notes, cacheRef.current, setStage);
      setStage("Searching your stickies…");
      const queryVector = await embedText(cleaned);
      const entries = notes.flatMap((note) => {
        const cached = cacheRef.current.get(note.client_key);
        return cached ? [{ key: note.client_key, vector: cached.vector }] : [];
      });
      const ranked = rankByVector(queryVector, entries);
      setSources(toSources(notes, ranked));
      setStage("Writing answer…");
      const result = await fetchAnswer(cleaned, packContext(notes, ranked.map((r) => r.key)));
      setAnswer(result.answer);
      setCaption(result.caption);
      setNotice(result.notice);
    } catch {
      const ranked = keywordRank(
        cleaned,
        notes.map((note) => ({ key: note.client_key, text: noteSearchText(note) })),
      );
      setSources(toSources(notes, ranked));
      setNotice("Semantic search unavailable here — showing keyword matches instead.");
      setStage("Writing answer…");
      const result = await fetchAnswer(cleaned, packContext(notes, ranked.map((r) => r.key)));
      setAnswer(result.answer);
      setCaption(result.caption);
      if (result.answer) setNotice(null);
    } finally {
      setBusy(false);
      setStage(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to stickies
      </button>
      <h2 className="text-2xl font-bold text-slate-900">✨ Ask your board</h2>
      <p className="mt-1 text-sm text-slate-500">
        Ask anything about your stickies — answers come from your own notes. Search runs on this
        device; a free AI key on the server writes the answer.
      </p>

      <form
        className="mt-5 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="e.g. How much did the car repair cost?"
          aria-label="Ask your stickies a question"
          maxLength={1000}
          className="min-w-0 flex-1 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-[15px] shadow-sm outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-200"
        />
        <button
          type="submit"
          disabled={busy || sanitizeQuestion(question) === null || notes.length === 0}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-purple-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="size-4" aria-hidden="true" />
          )}
          Ask
        </button>
      </form>

      {busy && stage && (
        <p className="mt-3 inline-flex items-center gap-2 text-sm text-slate-500" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> {stage}
        </p>
      )}

      {!asked && notes.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => void ask(suggestion)}
              className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-[13px] text-slate-700 shadow-sm transition hover:border-purple-300 hover:text-purple-700"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      {notes.length === 0 && (
        <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
          No stickies yet — create some on the board, then ask away.
        </p>
      )}

      {answer && (
        <section className="mt-6 rounded-2xl border border-purple-200 bg-purple-50 p-5 shadow-sm" aria-live="polite">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-purple-700">
            Answer{caption ? <span className="font-normal normal-case text-purple-500">{caption}</span> : null}
          </h3>
          <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">{answer}</p>
        </section>
      )}

      {notice && !answer && (
        <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{notice}</p>
      )}

      {asked && !busy && sources.length === 0 && notes.length > 0 && (
        <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
          No stickies match that yet — try rephrasing, or add a sticky about it first.
        </p>
      )}

      {sources.length > 0 && (
        <section className="mt-6">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Closest stickies
          </h3>
          <div className="mt-3 space-y-3">
            {sources.map(({ note, score }) => (
              <button
                key={note.client_key}
                type="button"
                onClick={() => onOpenNote(note)}
                className="block w-full rounded-2xl p-4 text-left shadow-sm transition hover:shadow-md"
                style={{ backgroundColor: note.color ?? "#fff3a6" }}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-[15px] font-semibold text-slate-900">
                    {noteTitle(note)}
                  </span>
                  <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {Math.round(score * 100)}% match
                  </span>
                </span>
                <span className="mt-1 line-clamp-3 block whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {(note.text ?? "").trim()}
                </span>
                {note.date && <span className="mt-1 block text-xs text-slate-500">{note.date}</span>}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
