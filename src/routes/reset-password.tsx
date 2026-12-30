import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CircleCheck, CircleX, KeyRound, Loader2 } from "lucide-react";

import { LogoMark } from "@/components/layout/logo";
import { PasswordVisibilityToggle, StrengthMeter } from "@/components/auth/password-field";
import { assessNumericPin } from "@/lib/password-strength";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset keypad password — Scylla" },
      { name: "description", content: "Set a new numeric password for your private Scylla." },
      { property: "og:title", content: "Reset keypad password — Scylla" },
      { property: "og:description", content: "Set a new numeric password for your private Scylla." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ResetPassword,
});

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-200";

// Read the emailed link params once at module load (client only). The
// route effect below strips them from the URL with replaceState so they
// don't linger in history; module scope keeps them captured even though
// the router treats that replaceState as a navigation and remounts us.
const initialLink = (() => {
  if (typeof window === "undefined") return { code: "", token_hash: "", flow_id: "" };
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const type = params.get("type") || hash.get("type");
  return {
    code: params.get("code") || "",
    token_hash: type === "recovery" ? params.get("token_hash") || hash.get("token_hash") || "" : "",
    flow_id: params.get("sb_flow_id") || "",
  };
})();

function ResetPassword() {
  const link = initialLink;
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    // Strip the one-time credentials from the URL so they don't linger in
    // history/share logs (the values themselves were captured at module load).
    if (initialLink.code || initialLink.token_hash) {
      window.history.replaceState(null, "", "/reset-password");
    }
    setReady(true);
  }, []);

  const validLink = Boolean(link.code || link.token_hash);
  const pin = assessNumericPin(password);
  const matches = confirmation.length > 0 && password === confirmation;

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!/^[0-9]{12,72}$/.test(password)) {
      setMessage("Choose a numeric password of 12–72 digits.");
      return;
    }
    if (password !== confirmation) {
      setMessage("The passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage("Updating password…");
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...link, password }),
      });
      const result: unknown = await response.json();
      const text = result && typeof result === "object" ? Reflect.get(result, response.ok ? "message" : "error") : null;
      setMessage(typeof text === "string" ? text : "Could not update the password. Request a new reset link.");
      if (response.ok) {
        setDone(true);
        setPassword("");
        setConfirmation("");
      }
    } catch {
      setMessage("Could not reach the server. Request a new link if retrying fails.");
    } finally {
      setBusy(false);
    }
  }

  const alertClass = done
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : message.startsWith("Updating")
      ? "border-blue-200 bg-blue-50 text-blue-800"
      : "border-red-200 bg-red-50 text-red-700";

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-gradient-to-b from-[#eef3fd] via-[#f8fafd] to-[#e2ecfa] px-4 py-10">
      <div aria-hidden="true" className="absolute -top-24 -left-24 size-72 rounded-full bg-[#1a73e8]/10 blur-3xl" />
      <div aria-hidden="true" className="absolute -right-24 -bottom-24 size-72 rounded-full bg-[#1a73e8]/10 blur-3xl" />
      <div className="auth-enter relative w-full max-w-sm rounded-[28px] border border-white/70 bg-white/85 p-6 shadow-[0_24px_60px_rgba(26,64,140,0.18)] backdrop-blur-xl">
        <LogoMark className="mx-auto size-14 shadow-lg shadow-blue-600/20 animate-[scylla-bob_2.6s_ease-in-out_infinite]" />
        <h1 className="mt-3 text-center text-2xl font-bold tracking-tight text-slate-800">Set keypad password</h1>
        <p className="mt-1 text-center text-sm text-slate-500">Use 12–72 unique digits. Avoid dates and repeated numbers.</p>

        {!ready ? (
          <p role="status" className="mt-6 flex items-center justify-center gap-2 text-sm text-slate-600">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Checking reset link…
          </p>
        ) : !validLink && !done ? (
          <div className="mt-6 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-full bg-amber-100 text-amber-700">
              <KeyRound className="size-6" aria-hidden="true" />
            </span>
            <p role="status" className="mt-3 text-sm text-slate-600">
              This reset link is missing or has expired. Open a new password reset link from your email in the same
              browser where you requested it.
            </p>
            <Link
              to="/login"
              className="mt-4 inline-flex w-full items-center justify-center rounded-full bg-[#1a73e8] py-2.5 text-sm font-medium text-white shadow-[0_4px_18px_rgba(26,115,232,0.35)] transition-colors hover:bg-[#0b57d0]"
            >
              Back to sign in
            </Link>
          </div>
        ) : null}

        {ready && validLink && !done && (
          <form onSubmit={submit} className="mt-6">
            <label htmlFor="newPassword" className="block text-sm font-medium text-slate-700">
              New numeric password
            </label>
            <div className="relative">
              <input
                id="newPassword"
                type={visible ? "text" : "password"}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="new-password"
                autoFocus
                maxLength={72}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className={`${inputClass} pr-11`}
                placeholder="12–72 digits"
              />
              <PasswordVisibilityToggle tone="light" visible={visible} onToggle={() => setVisible((v) => !v)} />
            </div>
            {password.length > 0 && (
              <>
                <StrengthMeter score={pin.score} label={pin.label} dark={false} />
                <p className="mt-1 text-xs text-slate-400">Aim for 20+ digits with at least 6 different digits.</p>
              </>
            )}

            <label htmlFor="confirmPassword" className="mt-4 block text-sm font-medium text-slate-700">
              Confirm numeric password
            </label>
            <div className="relative">
              <input
                id="confirmPassword"
                type={visible ? "text" : "password"}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="new-password"
                maxLength={72}
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                required
                className={`${inputClass} pr-11`}
                placeholder="Repeat the digits"
              />
              <PasswordVisibilityToggle tone="light" visible={visible} onToggle={() => setVisible((v) => !v)} />
            </div>
            {confirmation.length > 0 && (
              <p role="status" className={`mt-2 flex items-center gap-1.5 text-xs font-medium ${matches ? "text-emerald-600" : "text-red-500"}`}>
                {matches ? (
                  <>
                    <CircleCheck className="size-3.5" aria-hidden="true" /> Passwords match
                  </>
                ) : (
                  <>
                    <CircleX className="size-3.5" aria-hidden="true" /> Passwords don&rsquo;t match yet
                  </>
                )}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8] py-2.5 text-sm font-medium text-white shadow-[0_4px_18px_rgba(26,115,232,0.35)] transition-colors hover:bg-[#0b57d0] disabled:opacity-60"
            >
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {busy ? "Updating…" : "Save keypad password"}
            </button>
          </form>
        )}

        {done && (
          <div className="mt-6 text-center">
            <CircleCheck className="mx-auto size-12 text-emerald-500" aria-hidden="true" />
            <p className="mt-2 text-sm text-slate-600">Your keypad password is updated. Unlock your board with the new digits.</p>
            <Link
              to="/board"
              reloadDocument
              className="mt-4 inline-flex w-full items-center justify-center rounded-full bg-[#1a73e8] py-2.5 text-sm font-medium text-white shadow-[0_4px_18px_rgba(26,115,232,0.35)] transition-colors hover:bg-[#0b57d0]"
            >
              Return to keypad
            </Link>
          </div>
        )}

        {message && (
          <p role="status" className={`mt-4 rounded-xl border px-3.5 py-2.5 text-sm ${alertClass}`}>
            {message}
          </p>
        )}

        {!done && (
          <div className="mt-5 flex items-center justify-between text-sm">
            <Link to="/board" reloadDocument className="font-medium text-[#1a73e8] hover:underline">
              Return to keypad
            </Link>
            <Link to="/login" className="text-slate-500 hover:underline">
              Sign in instead
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
