import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound, LogOut, Monitor, ShieldCheck, User } from "lucide-react";
import { recordField } from "@/lib/dashboard";
import { uploadScyllaFile } from "@/lib/dashboard-create";

type SessionRow = { id: string; created_at: string; expires_at: string; current: boolean };
type ProfileRow = {
  email: string;
  displayName: string;
  avatarMediaId: number | null;
  avatarUrl: string | null;
  createdAt: string;
  storage: string;
};

function parseProfile(payload: unknown): ProfileRow | null {
  const raw = recordField(payload, "profile");
  const email = recordField(raw, "email");
  if (typeof email !== "string" || !email) return null;
  const displayName = recordField(raw, "displayName");
  const avatarUrl = recordField(raw, "avatarUrl");
  const avatarMediaId = recordField(raw, "avatarMediaId");
  const createdAt = recordField(raw, "createdAt");
  const storage = recordField(raw, "storage");
  return {
    email,
    displayName: typeof displayName === "string" ? displayName : "",
    avatarMediaId: typeof avatarMediaId === "number" && avatarMediaId > 0 ? avatarMediaId : null,
    avatarUrl: typeof avatarUrl === "string" && avatarUrl ? avatarUrl : null,
    createdAt: typeof createdAt === "string" ? createdAt : "",
    storage: typeof storage === "string" ? storage : "",
  };
}

async function postProfile(body: { display_name?: string; avatar_media_id?: number | null }): Promise<ProfileRow | null> {
  const response = await fetch("/api/profile", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = recordField(payload, "error");
    throw new Error(typeof message === "string" && message ? message : "Could not save your profile. Try again.");
  }
  return parseProfile(payload);
}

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
 * Profile & security page (`/dashboard?view=account`): profile (display
 * name + avatar, both DB modes), change password (both modes), a universal
 * Sign out button (both modes), and active sessions (SQLite mode lists
 * them; Supabase mode returns an empty list — shown as an explanatory note).
 */
export function AccountView({
  email,
  onBack,
  onProfileChange,
}: {
  email: string | null;
  onBack: () => void;
  onProfileChange?: ((displayName: string, avatarUrl: string | null) => void) | undefined;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const loadProfile = useCallback(async () => {
    try {
      const response = await fetch("/api/profile", { credentials: "include" });
      const payload: unknown = await response.json().catch(() => null);
      const parsed = response.ok ? parseProfile(payload) : null;
      if (parsed) {
        setProfile(parsed);
        setNameDraft(parsed.displayName);
      }
    } catch {
      /* profile card stays in its loading/empty state */
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  function applyProfile(next: ProfileRow | null) {
    if (!next) return;
    setProfile(next);
    setNameDraft(next.displayName);
    onProfileChange?.(next.displayName, next.avatarUrl);
  }

  async function submitName(event: FormEvent) {
    event.preventDefault();
    if (profileBusy) return;
    setProfileBusy(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      applyProfile(await postProfile({ display_name: nameDraft.trim().slice(0, 60) }));
      setProfileNotice("Profile saved.");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not save your profile. Try again.");
    } finally {
      setProfileBusy(false);
    }
  }

  async function onAvatarFile(file: File | null) {
    if (!file || profileBusy) return;
    setProfileBusy(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      const uploaded = await uploadScyllaFile(file);
      if (!uploaded || uploaded.classification.category !== "image") {
        setProfileError("Please choose an image file for your photo.");
        return;
      }
      applyProfile(await postProfile({ avatar_media_id: uploaded.mediaId }));
      setProfileNotice("Photo updated.");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not update your photo. Try again.");
    } finally {
      setProfileBusy(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  }

  async function removeAvatar() {
    if (profileBusy || !profile?.avatarMediaId) return;
    setProfileBusy(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      applyProfile(await postProfile({ avatar_media_id: null }));
      setProfileNotice("Photo removed.");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Could not remove your photo. Try again.");
    } finally {
      setProfileBusy(false);
    }
  }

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

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      /* redirect anyway — the server session cookie may already be gone */
    }
    window.location.href = "/login";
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
        <ShieldCheck className="size-6 text-blue-700" aria-hidden="true" /> Profile &amp; security
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        Signed in as <span className="font-medium text-slate-700">{email ?? "your account"}</span> — this
        password protects your dashboard, board and files.
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4">
        <p className="text-sm text-slate-600">
          <span className="font-medium text-slate-800">Done here?</span> Sign out to protect your board on
          this device.
        </p>
        <button
          type="button"
          onClick={() => void signOut()}
          disabled={signingOut}
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:opacity-60"
        >
          <LogOut className="size-4" aria-hidden="true" />
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>

      <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <User className="size-5 text-blue-700" aria-hidden="true" /> Your profile
        </h2>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          {profile?.avatarUrl ? (
            <img src={profile.avatarUrl} alt="Your profile" className="size-16 rounded-full object-cover" />
          ) : (
            <span
              aria-hidden="true"
              className="grid size-16 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-500 to-emerald-500 text-xl font-semibold text-white"
            >
              {(profile?.displayName || profile?.email || email || "S").charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-900">{profile?.displayName || profile?.email || email || "Your account"}</p>
            <p className="truncate text-sm text-slate-500">{profile?.email ?? email ?? ""}</p>
            {profile?.createdAt && <p className="text-xs text-slate-400">Member since {formatWhen(profile.createdAt)}</p>}
            {profile?.storage && (
              <p className="text-xs text-slate-400">
                {profile.storage === "sqlite" ? "Local database (SQLite)" : "Cloud database (Supabase)"}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="Upload a profile photo"
              onChange={(e) => void onAvatarFile(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              disabled={profileBusy}
              onClick={() => avatarInputRef.current?.click()}
              className="rounded-full border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              Change photo
            </button>
            {profile?.avatarMediaId && (
              <button
                type="button"
                disabled={profileBusy}
                onClick={() => void removeAvatar()}
                className="rounded-full border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
              >
                Remove photo
              </button>
            )}
            {profileBusy && <span className="text-xs text-slate-400">Saving…</span>}
          </div>
        </div>
        <form onSubmit={(e) => void submitName(e)} className="mt-4 flex max-w-md items-center gap-2">
          <label htmlFor="acct-display-name" className="sr-only">
            Display name
          </label>
          <input
            id="acct-display-name"
            value={nameDraft}
            onChange={(e) => setNameDraft(e.target.value)}
            maxLength={60}
            placeholder="Display name (shown around Scylla)"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={profileBusy}
            className="shrink-0 rounded-full bg-[#1a73e8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0b57d0] disabled:opacity-60"
          >
            Save name
          </button>
        </form>
        {profileError && (
          <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {profileError}
          </p>
        )}
        {profileNotice && (
          <p role="status" className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            {profileNotice}
          </p>
        )}
      </div>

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
