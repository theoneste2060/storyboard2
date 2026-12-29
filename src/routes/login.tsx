import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { recordField } from "@/lib/dashboard";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — Scylla" },
      { name: "description", content: "Sign in to your private Scylla board." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LoginPage,
});

type Mode = "login" | "signup";

/** Only same-origin absolute paths are honored as post-login targets. */
function safeNext(raw: string | null): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return "/dashboard";
}

function LoginPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nextRef = useRef("/dashboard");

  // Read ?next= and check for an existing session in a mount effect only
  // (reading window.location during render breaks SSR hydration).
  useEffect(() => {
    nextRef.current = safeNext(new URLSearchParams(window.location.search).get("next"));
    let cancelled = false;
    void fetch("/api/me", { credentials: "include" })
      .then((r) => {
        if (!cancelled && r.ok) window.location.href = nextRef.current;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(mode === "login" ? "/api/auth/login" : "/api/auth/signup", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), pass: password }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (response.ok && recordField(payload, "data") === 5) {
        window.location.href = nextRef.current;
        return;
      }
      const message = recordField(payload, "error");
      setError(
        typeof message === "string" && message
          ? message
          : mode === "login"
            ? "Could not sign in. Try again."
            : "Could not create the account. Try again.",
      );
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f8fafd] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center">
          <p className="text-3xl font-bold tracking-tight text-slate-900">Scylla</p>
          <p className="mt-1 text-sm text-slate-500">Your private sticky board</p>
        </div>

        <form
          onSubmit={(e) => void submit(e)}
          className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Lock className="size-5 text-blue-700" aria-hidden="true" />
            {mode === "login" ? "Sign in" : "Create your account"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "login"
              ? "Everything on this board is private — sign in to continue."
              : "One account protects your dashboard, board and files."}
          </p>

          <label className="mt-5 block text-sm font-medium text-slate-700" htmlFor="login-email">
            Email
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            placeholder="you@example.com"
          />

          <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
          />

          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-5 w-full rounded-full bg-[#1a73e8] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0b57d0] disabled:opacity-60"
          >
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>

          <div className="mt-4 flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
                setError(null);
              }}
              className="font-medium text-blue-700 hover:underline"
            >
              {mode === "login" ? "Create an account" : "I already have an account"}
            </button>
            {mode === "login" && (
              <a href="/reset-password" className="text-slate-500 hover:underline">
                Forgot password?
              </a>
            )}
          </div>
        </form>

        <p className="mt-4 text-center text-xs text-slate-400">
          Protected by your account — the board, dashboard and API all require sign-in.
        </p>
      </div>
    </div>
  );
}
