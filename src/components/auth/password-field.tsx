import { Eye, EyeOff, TriangleAlert } from "lucide-react";

/** Show/hide password toggle for use inside a relative field wrapper. */
export function PasswordVisibilityToggle({
  visible,
  onToggle,
  tone = "dark",
}: {
  visible: boolean;
  onToggle: () => void;
  tone?: "dark" | "light";
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={visible}
      aria-label={visible ? "Hide password" : "Show password"}
      className={`absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1.5 transition-colors ${
        tone === "dark" ? "text-white/80 hover:bg-white/15 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
      }`}
    >
      {visible ? <EyeOff className="size-4.5" aria-hidden="true" /> : <Eye className="size-4.5" aria-hidden="true" />}
    </button>
  );
}

/** Caps-lock warning shown under a password field while Caps Lock is on. */
export function CapsLockHint({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <p role="status" className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-200">
      <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" /> Caps Lock is on
    </p>
  );
}

const BAR_COLORS = ["bg-red-400", "bg-red-400", "bg-amber-400", "bg-lime-400", "bg-emerald-400"];

/** Four-segment strength meter (score 0–4) with a text label. */
export function StrengthMeter({ score, label, dark = true }: { score: number; label: string; dark?: boolean }) {
  return (
    <div className="mt-2" aria-label={`Password strength: ${label}`}>
      <div className="flex gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={`h-1.5 flex-1 rounded-full transition-colors ${step <= score ? BAR_COLORS[score] : dark ? "bg-white/25" : "bg-slate-200"}`}
          />
        ))}
      </div>
      <p className={`mt-1 text-xs ${dark ? "text-white/85" : "text-slate-500"}`}>
        {label}
        {score > 0 ? " password" : ""}
      </p>
    </div>
  );
}
