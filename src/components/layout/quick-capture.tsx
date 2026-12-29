import { useEffect, useRef, useState } from "react";
import { Zap } from "lucide-react";

import { localDateString } from "@/lib/dashboard";
import { shouldOpenQuickCapture } from "@/lib/quick-capture";

export type QuickCaptureSubmit = (
  text: string,
  date: string,
) => boolean | void | Promise<boolean | void>;

/**
 * Global quick-capture card: press N (or Alt+N) on any signed-in page to
 * capture a sticky without leaving context. Ctrl+Enter saves, Esc closes.
 * Saving is delegated to the host page — the dashboard creates via its
 * board API; the board page dispatches a `scylla:quick-add` event that the
 * board chrome turns into a note. Return `false` from onSubmit to keep the
 * card open (e.g. when the board is not ready yet).
 */
export function QuickCapture({ onSubmit }: { onSubmit: QuickCaptureSubmit }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [date, setDate] = useState(() => localDateString());
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setDate(localDateString());
      textareaRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (open) {
        if (event.key === "Escape") setOpen(false);
        return;
      }
      if (shouldOpenQuickCapture(event)) {
        event.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function handleSave() {
    const trimmed = text.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const result = await onSubmit(trimmed, date);
      if (result !== false) {
        setText("");
        setOpen(false);
      }
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center px-4 pt-[10vh]">
      <button
        type="button"
        aria-label="Close quick capture"
        onClick={() => setOpen(false)}
        className="absolute inset-0 bg-slate-900/30"
      />
      <div
        className="relative w-full max-w-lg rounded-2xl bg-white p-4 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Quick capture"
      >
        <div className="mb-3 flex items-center gap-2">
          <Zap className="size-4 text-blue-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-800">Quick capture</h2>
          <kbd className="ml-auto hidden rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 sm:inline-block">
            Alt+N
          </kbd>
        </div>
        <label htmlFor="quickCaptureText" className="sr-only">
          Sticky text
        </label>
        <textarea
          id="quickCaptureText"
          ref={textareaRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void handleSave();
            }
          }}
          rows={4}
          placeholder="Capture a sticky… add #tags to label it"
          className="w-full resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            Date
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="rounded-full border border-slate-300 px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-blue-500"
            />
          </label>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-full px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!text.trim() || saving}
              onClick={() => void handleSave()}
              className="rounded-full bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-[#0b57d0] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save sticky"}
            </button>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Ctrl+Enter saves · Esc cancels · Press N anywhere to capture
        </p>
      </div>
    </div>
  );
}
