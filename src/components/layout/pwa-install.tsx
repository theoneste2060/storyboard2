import { useEffect, useState } from "react";
import { Download, WifiOff } from "lucide-react";

type BeforeInstallPromptLike = { prompt: () => Promise<void> };

/** iPhone/iPad Safari never fires beforeinstallprompt — it needs manual
 *  Share → Add to Home Screen guidance instead. */
function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * "Install Scylla" button, shown only when the browser offers installation
 * (beforeinstallprompt) and the app is not already running installed.
 * Declining/clicking consumes the deferred prompt for this page load.
 * On iOS Safari (no install prompt API) it shows the manual steps instead.
 */
export function InstallAppButton() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptLike | null>(null);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    const nav = navigator as Navigator & { standalone?: boolean };
    if (window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone) {
      setInstalled(true);
      return;
    }
    setIos(isIosSafari());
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

  if (installed) return null;

  const buttonClass =
    "mx-3 mt-3 flex items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50";

  if (deferred) {
    return (
      <button
        type="button"
        onClick={() => {
          void deferred.prompt();
          setDeferred(null);
        }}
        className={buttonClass}
      >
        <Download className="size-4" aria-hidden="true" /> Install Scylla app
      </button>
    );
  }

  if (!ios) return null;
  return (
    <>
      <button type="button" onClick={() => setIosHelp((open) => !open)} aria-expanded={iosHelp} className={buttonClass}>
        <Download className="size-4" aria-hidden="true" /> Add Scylla to Home Screen
      </button>
      {iosHelp && (
        <ol className="mx-3 mt-2 list-decimal space-y-1 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm text-slate-600 shadow-sm">
          <li>Tap the <strong>Share</strong> button in Safari&rsquo;s toolbar.</li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
          <li>Tap <strong>Add</strong> — Scylla now opens like an app, even offline.</li>
        </ol>
      )}
    </>
  );
}

/** Slim "you're offline" pill for the sidebar (board edits sync on reconnect). */
export function OfflineBanner() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);
  if (online) return null;
  return (
    <div
      role="status"
      className="mx-3 mt-3 flex items-center gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900 ring-1 ring-amber-200"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      <span>You&rsquo;re offline — board changes sync when you reconnect.</span>
    </div>
  );
}
