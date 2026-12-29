/**
 * Quick capture helpers: the global "press N / Alt+N" shortcut that opens
 * the capture card from anywhere, and the sticky text built from Web Share
 * Target params (?title=&text=&url=) when Scylla is chosen as a share target.
 */

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Narrows an unknown event target (DOM node or test fake) to form-field-ness. */
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  if ("isContentEditable" in target && target.isContentEditable === true) return true;
  if ("tagName" in target && typeof target.tagName === "string")
    return EDITABLE_TAGS.has(target.tagName.toUpperCase());
  return false;
}

export type QuickCaptureShortcutEvent = {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  target: unknown;
};

/**
 * Alt+N always opens (even while typing, like browser shortcuts). Bare "n"
 * opens only when focus is not in a form field, so typing notes is safe.
 * Ctrl/Cmd+N are left alone (browser-reserved new-window shortcuts).
 */
export function shouldOpenQuickCapture(event: QuickCaptureShortcutEvent): boolean {
  if (event.ctrlKey || event.metaKey) return false;
  if (event.key.toLowerCase() !== "n") return false;
  if (event.altKey) return true;
  return !isEditableTarget(event.target);
}

export type SharedContent = {
  title?: string | null;
  text?: string | null;
  url?: string | null;
};

/** Join share-target parts into sticky text, skipping blanks and duplicates. */
export function buildSharedText(shared: SharedContent): string {
  const parts: string[] = [];
  for (const raw of [shared.title, shared.text, shared.url]) {
    const part = (raw ?? "").trim();
    if (!part) continue;
    if (parts.join("\n").includes(part)) continue;
    parts.push(part);
  }
  return parts.join("\n");
}

/**
 * Reads ?title=&text=&url= from the current URL (PWA share target), removes
 * the params so a refresh does not re-trigger, and returns the sticky text.
 * Returns "" when the page was not opened via the share sheet.
 */
export function consumeShareTarget(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const shared = buildSharedText({ title: params.get("title"), text: params.get("text"), url: params.get("url") });
    if (!shared) return "";
    const url = new URL(window.location.href);
    for (const key of ["title", "text", "url"]) url.searchParams.delete(key);
    window.history.replaceState(null, "", url.toString());
    return shared;
  } catch {
    return "";
  }
}
