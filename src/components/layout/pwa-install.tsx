import { useEffect, useState } from "react";
import { Download } from "lucide-react";

type BeforeInstallPromptLike = { prompt: () => Promise<void> };

/**
 * "Install Scylla" button, shown only when the browser offers installation
 * (beforeinstallprompt) and the app is not already running installed.
 * Declining/clicking consumes the deferred prompt for this page load.
 */
export function InstallAppButton() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptLike | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    if (window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone) {
      setInstalled(true);
      return;
    }
    const onPrompt = (event: Event) => {
      event.preventDefault();
      if (!("prompt" in event)) return;
      const promptValue: unknown = event.prompt;
      if (typeof promptValue !== "function") return;
      setDeferred({
        prompt: async () => {
          await Reflect.apply(promptValue, event, []);
        },
      });
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || !deferred) return null;
  return (
    <button
      type="button"
      onClick={() => {
        void deferred.prompt();
        setDeferred(null);
      }}
      className="mx-3 mt-3 flex items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
    >
      <Download className="size-4" aria-hidden="true" /> Install Scylla app
    </button>
  );
}
