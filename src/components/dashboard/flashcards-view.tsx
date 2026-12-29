import { useState, type FormEvent } from "react";
import { GraduationCap, Plus } from "lucide-react";

import {
  AppViewHeader,
  actionButtonClass,
  primaryButtonClass,
} from "@/components/dashboard/google-app-views";
import type { BoardNoteLike } from "@/lib/dashboard";
import {
  dueFlashcards,
  gradeFlashcard,
  masteredCount,
  parseFlashcardProgress,
  verseNotes,
  type FlashcardProgressMap,
  type VerseInput,
} from "@/lib/flashcards";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "scylla_flashcards_v1";

/** Verse flashcards: flip each 📖/#BibleStudy verse, grade yourself, and spaced repetition reschedules it. */
export function FlashcardsView({
  notes,
  today,
  onBack,
  onAddVerse,
  busy = false,
}: {
  notes: BoardNoteLike[];
  today: string;
  onBack: () => void;
  onAddVerse: (input: VerseInput) => void;
  busy?: boolean;
}) {
  const entries = verseNotes(notes);
  const [progress, setProgress] = useState<FlashcardProgressMap>(() => {
    if (typeof window === "undefined") return {};
    try {
      return parseFlashcardProgress(localStorage.getItem(STORAGE_KEY));
    } catch {
      return {};
    }
  });
  const [practiceAll, setPracticeAll] = useState(false);
  const [gradedKeys, setGradedKeys] = useState<string[]>([]);
  const [reviewed, setReviewed] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [reference, setReference] = useState("");
  const [verseText, setVerseText] = useState("");

  const due = dueFlashcards(entries, progress, today).filter((d) => !gradedKeys.includes(d.entry.key));
  const queue = practiceAll
    ? entries
        .filter((e) => !gradedKeys.includes(e.key))
        .map((entry) => ({ entry, progress: progress[entry.key] ?? null }))
    : due;
  const current = queue[0] ?? null;
  const currentKey = current?.entry.key ?? "done";
  const [flipFor, setFlipFor] = useState(currentKey);
  // Reset the flip whenever the current card changes (derived-state pattern).
  if (flipFor !== currentKey) {
    setFlipFor(currentKey);
    setFlipped(false);
  }

  function grade(know: boolean) {
    if (!current) return;
    const key = current.entry.key;
    const updated = { ...progress, [key]: gradeFlashcard(progress[key], know, today) };
    setProgress(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      /* storage unavailable (private mode) — grades last this session only */
    }
    setGradedKeys((prev) => [...prev, key]);
    setReviewed((n) => n + 1);
  }

  function submitVerse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verseText.trim()) return;
    onAddVerse({ reference, text: verseText });
    setReference("");
    setVerseText("");
    setFormOpen(false);
  }

  function startPracticeAll() {
    setPracticeAll(true);
    setGradedKeys([]);
    setReviewed(0);
  }

  const fieldClass =
    "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500";

  return (
    <section aria-label="Verse flashcards">
      <AppViewHeader
        title="Verse flashcards"
        subtitle="Your 📖 and #BibleStudy verses, brought back right before you'd forget them."
        onBack={onBack}
        actions={
          <button
            type="button"
            onClick={() => setFormOpen((open) => !open)}
            aria-expanded={formOpen}
            disabled={busy}
            className={primaryButtonClass}
          >
            <Plus className="size-4" aria-hidden="true" /> Add verse
          </button>
        }
      />

      {formOpen && (
        <form
          onSubmit={submitVerse}
          className="mb-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
          aria-label="Add a verse card"
        >
          <label htmlFor="verseReference" className="mb-1 block text-xs font-semibold text-slate-600">
            Reference
          </label>
          <input
            id="verseReference"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            placeholder="John 3:16"
            className={fieldClass}
          />
          <label htmlFor="verseText" className="mt-3 mb-1 block text-xs font-semibold text-slate-600">
            Verse text
          </label>
          <textarea
            id="verseText"
            value={verseText}
            onChange={(event) => setVerseText(event.target.value)}
            rows={3}
            placeholder="For God so loved the world…"
            className={fieldClass}
          />
          <button type="submit" disabled={busy || !verseText.trim()} className={cn(primaryButtonClass, "mt-3")}>
            Add verse card
          </button>
        </form>
      )}

      {entries.length > 0 && (
        <p className="mb-3 text-sm text-slate-600">
          {entries.length} verses · {due.length} due now · {masteredCount(entries, progress)} mastered
        </p>
      )}

      {entries.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-5 text-sm text-slate-600">
          No verse cards yet. Add one above, write a sticky headed “📖 John 3:16”, or tag a sticky #BibleStudy — it
          becomes a card here.
        </p>
      ) : !current ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-xl font-semibold text-slate-900">🎉 All caught up</p>
          <p className="mt-1 text-sm text-slate-600">
            Nothing is due right now{reviewed > 0 ? ` — you reviewed ${reviewed} this session` : ""}. Verses come back
            on their Leitner schedule (1 → 3 → 7 → 14 days).
          </p>
          <div className="mt-4 flex items-center justify-center gap-3">
            {!practiceAll && (
              <button type="button" onClick={startPracticeAll} className={primaryButtonClass}>
                Practice every verse
              </button>
            )}
            {practiceAll && (
              <button
                type="button"
                onClick={() => { setPracticeAll(false); setGradedKeys([]); setReviewed(0); }}
                className={actionButtonClass}
              >
                Back to due cards
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="[perspective:1200px]">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              aria-label={flipped ? "Show the reference again" : "Flip card to reveal the verse"}
              className="relative block h-80 w-full text-left"
            >
              <div
                className="relative h-full w-full transition-transform duration-500 [transform-style:preserve-3d]"
                style={{ transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)" }}
              >
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm [backface-visibility:hidden]">
                  <GraduationCap className="size-8 text-[#9334e6]" aria-hidden="true" />
                  <p className="text-center text-3xl font-semibold text-slate-900">{current.entry.front}</p>
                  <p className="text-sm text-slate-400">Click to reveal the verse</p>
                </div>
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl border border-[#d3e3fd] bg-[#e8f0fe] p-8 shadow-sm [backface-visibility:hidden]"
                  style={{ transform: "rotateY(180deg)" }}
                >
                  <p className="whitespace-pre-wrap text-center text-xl leading-relaxed text-slate-900">{current.entry.back}</p>
                  <p className="text-sm font-medium text-slate-500">{current.entry.front}</p>
                </div>
              </div>
            </button>
          </div>

          <div className="mt-4 flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={!flipped || busy}
              onClick={() => grade(false)}
              className={cn(actionButtonClass, "border-red-300 text-red-700 hover:bg-red-50")}
            >
              Still learning
            </button>
            <button type="button" disabled={!flipped || busy} onClick={() => grade(true)} className={primaryButtonClass}>
              Know it ✓
            </button>
          </div>
          {!flipped && <p className="mt-2 text-center text-xs text-slate-400">Flip the card first, then grade yourself honestly.</p>}
          <p className="mt-3 text-center text-xs text-slate-500">
            {queue.length} card{queue.length === 1 ? "" : "s"} left · reviewed {reviewed} this session
            {current.progress ? ` · box ${current.progress.box}` : " · new card"}
          </p>
        </>
      )}
    </section>
  );
}
