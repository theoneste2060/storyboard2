import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Lock } from "lucide-react";
import { recordField } from "@/lib/dashboard";
import { LogoMark } from "@/components/layout/logo";
import { assessPassword } from "@/lib/password-strength";
import { CapsLockHint, PasswordVisibilityToggle, StrengthMeter } from "@/components/auth/password-field";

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

const REMEMBER_EMAIL_KEY = "scylla_login_email";

function readRememberedEmail(): string {
  try {
    return window.localStorage.getItem(REMEMBER_EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

function rememberEmail(email: string): void {
  try {
    window.localStorage.setItem(REMEMBER_EMAIL_KEY, email);
  } catch {
    /* storage unavailable — prefill is best-effort */
  }
}

function LoginPage() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [shake, setShake] = useState(false);
  const nextRef = useRef("/dashboard");

  // Read ?next= and check for an existing session in a mount effect only
  // (reading window.location during render breaks SSR hydration).
  useEffect(() => {
    const remembered = readRememberedEmail();
    if (remembered) setEmail(remembered);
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

  function triggerShake() {
    setShake(true);
    window.setTimeout(() => setShake(false), 450);
  }

  function trackCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState("CapsLock"));
  }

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
        rememberEmail(email.trim());
        window.location.href = nextRef.current;
        return;
      }
      triggerShake();
      const message = recordField(payload, "error");
      setError(
        typeof message === "string" && message
          ? message
          : mode === "login"
            ? "Could not sign in. Try again."
            : "Could not create the account. Try again.",
      );
    } catch {
      triggerShake();
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-white/40 bg-white/20 px-3.5 py-2.5 text-sm text-white shadow-inner outline-none backdrop-blur-md placeholder:text-white/60 focus:border-white/70 focus:bg-white/25 focus:ring-2 focus:ring-white/30";

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#3d6b22] px-4 py-10">
      {/* Scenic backdrop: Bigogwe hills — the board's default photo background,
          so the login already feels like home. Fixed cover layer + a soft
          gradient for text legibility. */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/images/bigogwe.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-gradient-to-b from-slate-950/35 via-slate-950/5 to-slate-950/40"
      />
      <p className="fixed bottom-3 right-4 z-10 text-xs text-white/75">
        Bigogwe hills, Nyabihu · Photo: RwandaTrip
      </p>

      <div className="relative z-10 w-full max-w-sm">
        <div className="text-center">
          <LogoMark className="mx-auto size-16 shadow-xl shadow-black/30 animate-[scylla-bob_2.6s_ease-in-out_infinite]" />
          <p className="mt-3 text-3xl font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
            Scylla
          </p>
          <p className="mt-1 text-sm text-white/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.5)]">
            Your private sticky board
          </p>
        </div>

        {/* Glassmorphism card: translucent white, blur + saturation over the photo */}
        <form
          onSubmit={(e) => void submit(e)}
          className={`auth-enter mt-6 rounded-[28px] border border-white/35 bg-gradient-to-br from-white/25 to-white/10 p-6 shadow-[0_8px_40px_rgba(0,0,0,0.28)] backdrop-blur-xl backdrop-saturate-150 ${shake ? "auth-shake" : ""}`}
        >
          <h1 className="flex items-center gap-2 text-lg font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.35)]">
            <Lock className="size-5 text-white" aria-hidden="true" />
            {mode === "login" ? "Sign in" : "Create your account"}
          </h1>
          <p className="mt-1 text-sm text-white/85">
            {mode === "login"
              ? "Everything on this board is private — sign in to continue."
              : "One account protects your dashboard, board and files."}
          </p>

          <label className="mt-5 block text-sm font-medium text-white/95" htmlFor="login-email">
            Email
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            spellCheck={false}
            autoFocus
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError(null);
            }}
            className={inputClass}
            placeholder="you@example.com"
          />

          <label className="mt-4 block text-sm font-medium text-white/95" htmlFor="login-password">
            Password
          </label>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={trackCapsLock}
              onKeyUp={trackCapsLock}
              onBlur={() => setCapsLock(false)}
              className={`${inputClass} pr-11`}
              placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
            />
            <PasswordVisibilityToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />
          </div>
          <CapsLockHint active={capsLock} />
          {mode === "signup" && password.length > 0 && (
            <>
              <StrengthMeter score={assessPassword(password).score} label={assessPassword(password).label} />
              <p className="mt-1 text-xs text-white/70">8–72 characters. 12+ with mixed case, a number and a symbol is strongest.</p>
            </>
          )}

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-red-200/40 bg-red-500/25 px-3.5 py-2.5 text-sm text-red-50 backdrop-blur-md"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#1a73e8]/90 py-2.5 text-sm font-medium text-white shadow-[0_4px_18px_rgba(26,115,232,0.45)] backdrop-blur-md transition-colors hover:bg-[#0b57d0]/95 disabled:opacity-60"
          >
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                {mode === "login" ? "Signing in…" : "Creating account…"}
              </>
            ) : mode === "login" ? (
              "Sign in"
            ) : (
              "Create account"
            )}
          </button>

          <div className="mt-4 flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => {
                setMode(mode === "login" ? "signup" : "login");
                setError(null);
                setPassword("");
                setShowPassword(false);
                setCapsLock(false);
              }}
              className="font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.4)] hover:underline"
            >
              {mode === "login" ? "Create an account" : "I already have an account"}
            </button>
            {mode === "login" && (
              <a href="/reset-password" className="text-white/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.4)] hover:underline">
                Forgot password?
              </a>
            )}
          </div>
        </form>

        <p className="mt-4 text-center text-xs text-white/80 drop-shadow-[0_1px_6px_rgba(0,0,0,0.55)]">
          Protected by your account — the board, dashboard and API all require sign-in.
        </p>
      </div>
    </div>
  );
}
