import { useRef, useState } from "react";
import { BookOpen, Plus } from "lucide-react";

import { AppViewHeader, primaryButtonClass } from "@/components/dashboard/google-app-views";
import {
  formatJournalDate,
  journalByMonth,
  journalEntries,
  journalForDate,
  onThisDayEntries,
  JOURNAL_TEMPLATE_BODY,
  type BoardNoteLike,
  type JournalEntry,
} from "@/lib/dashboard";
import { cn } from "@/lib/utils";

function entrySnippet(entry: JournalEntry): string {
  const flat = entry.body.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 2).join(" ");
  return flat.length > 110 ? `${flat.slice(0, 109)}…` : flat || "(empty entry)";
}

const rowClass = (active: boolean) =>
  cn(
    "flex w-full items-baseline gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors",
    active ? "border-blue-300 bg-[#e8f0fe]" : "border-slate-200 bg-white hover:bg-slate-50",
  );

/** Journal page: today's entry up top, past entries in a month-by-month memory archive. */
export function JournalView({
  notes,
  today,
  onBack,
  onSaveEntry,
  busy = false,
}: {
  notes: BoardNoteLike[];
  today: string;
  onBack: () => void;
  onSaveEntry: (existingKey: string | null, dateISO: string, body: string) => void;
  busy?: boolean;
}) {
  const entries = journalEntries(notes);
  const todayEntry = journalForDate(entries, today);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = selectedKey ? (entries.find((e) => e.key === selectedKey) ?? null) : todayEntry;
  const editorDate = selected?.dateISO ?? today;
  const editingKey = selected?.key ?? `new:${today}`;
  const [draft, setDraft] = useState("");
  const [draftFor, setDraftFor] = useState(editingKey);
  // Reset the draft when switching entries (React's derived-state pattern).
  if (draftFor !== editingKey) {
    setDraftFor(editingKey);
    setDraft(selected?.body ?? JOURNAL_TEMPLATE_BODY);
  }
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const focusEditor = () => setTimeout(() => textareaRef.current?.focus(), 0);

  function openNewEntry() {
    setSelectedKey(null);
    focusEditor();
  }

  const past = onThisDayEntries(entries, today);
  const groups = journalByMonth(entries);

  return (
    <section aria-label="Journal">
      <AppViewHeader
        title="Journal"
        subtitle="One dated entry a day — today's page up top, everything else in the month-by-month memory archive below."
        onBack={onBack}
        actions={
          <button type="button" onClick={openNewEntry} disabled={busy} className={primaryButtonClass}>
            <Plus className="size-4" aria-hidden="true" /> New entry
          </button>
        }
      />

      {past.length > 0 && (
        <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <BookOpen className="size-4 text-amber-600" aria-hidden="true" /> On this day
          </h2>
          <div className="mt-2 space-y-1.5">
            {past.map((entry) => (
              <button
                key={entry.key}
                type="button"
                onClick={() => { setSelectedKey(entry.key); focusEditor(); }}
                className="block w-full rounded-lg px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-white/70"
              >
                <span className="font-medium">{formatJournalDate(entry.dateISO)}</span>
                <span className="text-slate-500"> — {entrySnippet(entry)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold text-slate-900">{formatJournalDate(editorDate)}</h2>
          {editorDate === today ? (
            <span className="rounded-full bg-[#e8f0fe] px-2 py-0.5 text-xs font-semibold text-[#0b57d0]">Today</span>
          ) : (
            <>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Past entry</span>
              <button
                type="button"
                onClick={openNewEntry}
                disabled={busy}
                className="ml-auto text-sm font-medium text-blue-700 hover:underline"
              >
                Back to today
              </button>
            </>
          )}
        </div>
        <label htmlFor="journalEntryText" className="sr-only">
          Journal entry for {formatJournalDate(editorDate)}
        </label>
        <textarea
          id="journalEntryText"
          ref={textareaRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={9}
          placeholder={"Write today's entry… the prompts are just a starting point."}
          className="mt-3 w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-[15px] leading-relaxed text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSaveEntry(selected?.key ?? null, editorDate, draft)}
            className={primaryButtonClass}
          >
            {busy ? "Saving…" : "Save entry"}
          </button>
          <span className="text-xs text-slate-500">
            One entry per day, saved as a dated 📔 sticky — it lives on your board and in this archive.
          </span>
        </div>
      </div>

      <h2 className="mb-2 text-sm font-semibold text-slate-800">Memory archive</h2>
      {groups.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-5 text-sm text-slate-600">
          No journal entries yet. Write today's above — or stamp the 📔 Journal template onto the board and it will
          show up here.
        </p>
      ) : (
        groups.map((group) => (
          <div key={group.month} className="mb-5">
            <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {group.label} · {group.entries.length}
            </h3>
            <div className="space-y-1.5">
              {group.entries.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => { setSelectedKey(entry.key); focusEditor(); }}
                  aria-current={selected?.key === entry.key ? "true" : undefined}
                  className={rowClass(selected?.key === entry.key)}
                >
                  <span className="shrink-0 text-sm font-medium text-slate-800">{formatJournalDate(entry.dateISO)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-500">{entrySnippet(entry)}</span>
                </button>
              ))}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
