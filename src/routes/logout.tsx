import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/logout")({
  head: () => ({
    meta: [
      { title: "Signing out — Scylla" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LogoutPage,
});

/**
 * `/logout` page: ends the server session (both DB modes via
 * `/api/auth/logout`) then sends the browser to `/login`, so the URL never
 * 404s. Runs in a mount effect only — a route loader would also fire
 * during SSR, where the relative logout call cannot run. Redirects even
 * if the call fails (the session cookie may already be gone).
 */
function LogoutPage() {
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth/logout", { method: "POST", credentials: "include" })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) window.location.replace("/login");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="grid min-h-screen place-items-center bg-[#f8fafd] px-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 className="size-8 animate-spin text-blue-700" aria-hidden="true" />
        <p className="text-sm text-slate-600" role="status">
          Signing you out…
        </p>
        <a href="/login" className="text-sm font-medium text-blue-700 hover:underline">
          Continue to sign in
        </a>
      </div>
    </main>
  );
}
