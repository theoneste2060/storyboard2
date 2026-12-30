/**
 * Service-worker registration for the React app (dashboard-first visits
 * included — the board registers the same /sw.js from storyboard-chrome.js).
 * When a newer shell takes over (controllerchange after the first install),
 * reload once so the page runs the new version instead of a stale mix.
 */

/** True when a controller change should reload the page to activate the
 *  newly installed shell (never on the first-ever install, never twice). */
export function updateReloadAllowed(hadController: boolean, alreadyReloaded: boolean): boolean {
  return hadController && !alreadyReloaded;
}

export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!updateReloadAllowed(hadController, reloaded)) return;
    reloaded = true;
    window.location.reload();
  });
  // Same script/scope the board registers — a no-op duplicate when both run.
  navigator.serviceWorker.register("/sw.js").catch(() => {
    /* offline cache is progressive enhancement */
  });
}
