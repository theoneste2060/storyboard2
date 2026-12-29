import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound, Monitor, ShieldCheck } from "lucide-react";
import { recordField } from "@/lib/dashboard";

type SessionRow = { id: string; created_at: string; expires_at: string; current: boolean };

function parseSessions(payload: unknown): SessionRow[] | null {
  const raw = recordField(payload, "sessions");
  if (!Array.isArray(raw)) return null;
  const out: SessionRow[] = [];
  for (const item of raw) {
    const id = recordField(item, "id");
    if (typeof id !== "string" || !id) continue;
    const created = recordField(item, "created_at");
    const expires = recordField(item, "expires_at");
    out.push({
      id,
      created_at: typeof created === "string" ? created : "",
      expires_at: typeof expires === "string" ? expires : "",
      current: recordField(item, "current") === true,
    });
  }
  return out;
}

function formatWhen(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
}

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

/**
 * Account & security page (`/dashboard?view=account`): change password
 * (both DB modes) and manage active sessions (SQLite mode lists them;
 * Supabase mode returns an empty list — shown as an explanatory note).
 */
export function AccountView({ email, onBack }: { email: string | null; onBack: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const response = await fetch("/api/auth/sessions", { credentials: "include" });
      const payload: unknown = await response.json().catch(() => null);
      setSessions(response.ok ? parseSessions(payload) : []);
    } catch {
      setSessions([]);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function submitChange(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    if (next !== confirm) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current, pass: next }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (response.ok && recordField(payload, "data") === 1) {
        const message = recordField(payload, "message");
        setNotice(typeof message === "string" && message ? message : "Password changed.");
        setCurrent("");
        setNext("");
        setConfirm("");
        void loadSessions();
        return;
      }
      const message = recordField(payload, "error");
      setError(typeof message === "string" && message ? message : "Could not change the password. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(session: SessionRow) {
    if (revokingId) return;
    setRevokingId(session.id);
    try {
      const response = await fetch("/api/auth/revoke-session", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: session.id }),
      });
      if (!response.ok) {
        setError("Could not revoke that session. Try again.");
        return;
      }
      if (session.current) {
        window.location.href = "/login";
        return;
      }
      await loadSessions();
    } catch {
      setError("Could not revoke that session. Try again.");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <section aria-label="Account and security" className="mx-auto max-w-xl">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Overview
      </button>
      <h1 className="mt-3 flex items-center gap-2 text-xl font-semibold text-slate-900">
        <ShieldCheck className="size-6 text-blue-700" aria-hidden="true" /> Account &amp; security
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        Signed in as <span className="font-medium text-slate-700">{email ?? "your account"}</span> — this
        password protects your dashboard, board and files.
      </p>

      <form
        onSubmit={(e) => void submitChange(e)}
        className="mt-5 rounded-2xl border border-slate-200 bg-white p-5"
      >
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <KeyRound className="size-5 text-blue-700" aria-hidden="true" /> Change password
        </h2>
        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="acct-current">
          Current password
        </label>
        <input
          id="acct-current"
          type="password"
          autoComplete="current-password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className={inputClass}
        />
        <label className="mt-3 block text-sm font-medium text-slate-700" htmlFor="acct-new">
          New password
        </label>
        <input
          id="acct-new"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className={inputClass}
          placeholder="At least 8 characters"
        />
        <label className="mt-3 block text-sm font-medium text-slate-700" htmlFor="acct-confirm">
          Confirm new password
        </label>
        <input
          id="acct-confirm"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={inputClass}
        />
        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {notice}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 rounded-full bg-[#1a73e8] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0b57d0] disabled:opacity-60"
        >
          {busy ? "Changing…" : "Change password"}
        </button>
      </form>

      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Monitor className="size-5 text-blue-700" aria-hidden="true" /> Active sessions
        </h2>
        {sessions === null && <p className="mt-3 text-sm text-slate-500">Loading sessions…</p>}
        {sessions !== null && sessions.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">
            You are signed in on this device. The session list is available in local (SQLite) mode.
          </p>
        )}
        {sessions !== null && sessions.length > 0 && (
          <ul className="mt-3 divide-y divide-slate-100">
            {sessions.map((session) => (
              <li key={session.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    {session.current ? "This device" : "Another sign-in"}
                    {session.current && (
                      <span className="rounded-full bg-[#d3e3fd] px-2 py-0.5 text-[11px] font-semibold text-blue-900">
                        Current
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500">
                    Signed in {formatWhen(session.created_at)}
                    {session.expires_at ? ` · expires ${formatWhen(session.expires_at)}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={revokingId === session.id}
                  onClick={() => void revoke(session)}
                  className="shrink-0 rounded-full border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                >
                  {revokingId === session.id ? "Revoking…" : session.current ? "Sign out" : "Revoke"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
