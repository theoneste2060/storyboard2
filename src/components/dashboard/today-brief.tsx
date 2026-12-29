import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, BellRing, RefreshCw } from "lucide-react";

import { isImportantNote, noteTitle, upcomingTaskNotes, type BoardNoteLike, type UpcomingTask } from "@/lib/dashboard";
import { dueTodayTaskNotes, overdueTaskNotes, pickRandomImportant, todayDatedNotes } from "@/lib/recurrence";
import { cn } from "@/lib/utils";

const NOTIFY_PREF_KEY = "scylla_notify";
const NOTIFIED_KEY = "scylla_notified_for";

function formatTodayLabel(today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  const date = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1);
  return new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(date);
}

function friendlyDue(due: string, today: string): string {
  if (due < today) {
    const diff = Math.round((Date.parse(today + "T00:00:00Z") - Date.parse(due + "T00:00:00Z")) / 86400000);
    return `${diff}d overdue`;
  }
  if (due === today) return "due today";
  const diff = Math.round((Date.parse(due + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000);
  return diff === 1 ? "tomorrow" : due;
}

function BriefRow({
  note,
  detail,
  tone,
  onOpen,
}: {
  note: BoardNoteLike;
  detail: string;
  tone: string;
  onOpen: (note: BoardNoteLike) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(note)}
      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-100"
    >
      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", tone)} />
      <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{noteTitle(note)}</span>
      <span className="shrink-0 text-xs text-slate-500">{detail}</span>
    </button>
  );
}

function BriefSection({
  title,
  tone,
  moreCount,
  children,
}: {
  title: string;
  tone: string;
  moreCount: number;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className={cn("mb-1 px-2 text-xs font-semibold uppercase tracking-wider", tone)}>{title}</h3>
      <div className="space-y-0.5">{children}</div>
      {moreCount > 0 && <p className="px-2 pt-0.5 text-xs text-slate-400">+{moreCount} more</p>}
    </div>
  );
}

/**
 * Today brief (dashboard overview): overdue + due-today tasks, today's dated
 * stickies, what's coming up this week, and one random ★ important sticky to
 * resurface. With notifications enabled (opt-in), overdue/due items also
 * fire a single browser notification per day-state and an app-icon badge.
 */
export function TodayBrief({
  notes,
  today,
  onOpen,
}: {
  notes: BoardNoteLike[];
  today: string;
  onOpen: (note: BoardNoteLike) => void;
}) {
  const overdue = useMemo(() => overdueTaskNotes(notes, today), [notes, today]);
  const dueToday = useMemo(() => dueTodayTaskNotes(notes, today), [notes, today]);
  const comingUp = useMemo(() => upcomingTaskNotes(notes, today, 7).filter((t) => t.due > today), [notes, today]);
  const datedToday = useMemo(() => todayDatedNotes(notes, today), [notes, today]);
  const [resurfaceKey, setResurfaceKey] = useState<string | null>(null);
  const resurface = useMemo(() => {
    const pinned = resurfaceKey ? notes.find((n) => n.client_key === resurfaceKey) : undefined;
    return pinned ?? pickRandomImportant(notes);
  }, [notes, resurfaceKey]);

  const lastNotificationRef = useRef<Notification | null>(null);
  const [notifyOn, setNotifyOn] = useState(false);
  const [permission, setPermission] = useState<string>("default");
  useEffect(() => {
    try {
      setNotifyOn(window.localStorage.getItem(NOTIFY_PREF_KEY) === "1");
    } catch {
      /* storage unavailable */
    }
    setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  }, []);

  const attentionCount = overdue.length + dueToday.length;

  // App-icon badge with the number of tasks needing attention.
  useEffect(() => {
    const nav = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (attentionCount > 0) void nav.setAppBadge?.(attentionCount);
    else void nav.clearAppBadge?.();
  }, [attentionCount]);

  // One summary notification per day-state (so it does not spam on rerenders).
  useEffect(() => {
    if (!notifyOn || permission !== "granted" || attentionCount === 0) return;
    const stamp = `${today}|${overdue.length}|${dueToday.length}|${overdue[0]?.note.client_key ?? ""}|${dueToday[0]?.note.client_key ?? ""}`;
    try {
      if (window.localStorage.getItem(NOTIFIED_KEY) === stamp) return;
      window.localStorage.setItem(NOTIFIED_KEY, stamp);
    } catch {
      /* storage unavailable — still notify */
    }
    lastNotificationRef.current?.close();
    lastNotificationRef.current = new Notification("Scylla — tasks need attention", {
      body: `${overdue.length} overdue · ${dueToday.length} due today`,
    });
  }, [notifyOn, permission, attentionCount, today, overdue, dueToday]);

  async function toggleNotify() {
    if (typeof Notification === "undefined") return;
    if (notifyOn) {
      setNotifyOn(false);
      try {
        window.localStorage.removeItem(NOTIFY_PREF_KEY);
      } catch {
        /* ignore */
      }
      return;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === "granted") {
      setNotifyOn(true);
      try {
        window.localStorage.setItem(NOTIFY_PREF_KEY, "1");
      } catch {
        /* ignore */
      }
    }
  }

  const taskRow = (t: UpcomingTask, tone: string) => (
    <BriefRow key={t.note.client_key} note={t.note} detail={friendlyDue(t.due, today)} tone={tone} onOpen={onOpen} />
  );

  if (!overdue.length && !dueToday.length && !datedToday.length && !comingUp.length && !resurface) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Today brief">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-[15px] font-semibold text-slate-900">Today</h2>
        <span className="text-sm text-slate-500">{formatTodayLabel(today)}</span>
        {permission !== "unsupported" && (
          <button
            type="button"
            onClick={() => void toggleNotify()}
            aria-pressed={notifyOn}
            className={cn(
              "ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition",
              notifyOn ? "bg-[#d3e3fd] text-blue-950" : "border border-slate-300 text-slate-600 hover:bg-slate-50",
            )}
          >
            {notifyOn ? <BellRing className="size-3.5" aria-hidden="true" /> : <Bell className="size-3.5" aria-hidden="true" />}
            {notifyOn ? "Notifications on" : permission === "denied" ? "Notifications blocked" : "Notify me"}
          </button>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          {overdue.length > 0 && (
            <BriefSection title={`Overdue · ${overdue.length}`} tone="text-red-600" moreCount={Math.max(0, overdue.length - 5)}>
              {overdue.slice(0, 5).map((t) => taskRow(t, "bg-red-500"))}
            </BriefSection>
          )}
          {dueToday.length > 0 && (
            <BriefSection title={`Due today · ${dueToday.length}`} tone="text-amber-600" moreCount={Math.max(0, dueToday.length - 5)}>
              {dueToday.slice(0, 5).map((t) => taskRow(t, "bg-amber-500"))}
            </BriefSection>
          )}
          {datedToday.length > 0 && (
            <BriefSection title="On the board today" tone="text-blue-600" moreCount={Math.max(0, datedToday.length - 5)}>
              {datedToday.slice(0, 5).map((note) => (
                <BriefRow key={note.client_key} note={note} detail={note.date ?? ""} tone="bg-blue-500" onOpen={onOpen} />
              ))}
            </BriefSection>
          )}
        </div>

        <div className="space-y-4">
          {comingUp.length > 0 && (
            <BriefSection title="Coming up · 7 days" tone="text-slate-500" moreCount={Math.max(0, comingUp.length - 3)}>
              {comingUp.slice(0, 3).map((t) => taskRow(t, "bg-slate-400"))}
            </BriefSection>
          )}
          {resurface && isImportantNote(resurface) && (
            <div>
              <h3 className="mb-1 px-2 text-xs font-semibold uppercase tracking-wider text-amber-600">Worth revisiting ★</h3>
              <div className="rounded-xl bg-amber-50 px-2 py-1.5">
                <BriefRow note={resurface} detail={resurface.date ?? ""} tone="bg-amber-400" onOpen={onOpen} />
                <button
                  type="button"
                  onClick={() => {
                    const others = notes.filter((n) => n.client_key !== resurface.client_key);
                    setResurfaceKey(pickRandomImportant(others)?.client_key ?? resurface.client_key);
                  }}
                  className="inline-flex items-center gap-1 px-2 pb-1 pt-0.5 text-xs font-medium text-amber-700 hover:underline"
                >
                  <RefreshCw className="size-3" aria-hidden="true" /> Another one
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
