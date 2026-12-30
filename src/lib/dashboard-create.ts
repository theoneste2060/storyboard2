import { enqueueOutbox, isOfflineNow } from "./offline-sync";
import {
  buildQuickCaptureNote,
  classifyUpload,
  contactNoteText,
  driveFileText,
  fallbackMimeForName,
  journalEntryText,
  noteToPayload,
  parseTaskDue,
  parseAppView,
  parseDriveFileRef,
  renamedDriveFileText,
  type BoardNoteLike,
  type ContactInput,
  type DashboardAppView,
  type UploadClassification,
} from "@/lib/dashboard";
import { withMediaText, type MediaTextKind } from "@/lib/media-text";
import { verseNoteText, type VerseInput } from "@/lib/flashcards";
import { nextRecurrenceDate, parseRecurrence, recurrenceLabel, recurrenceSpawnText } from "@/lib/recurrence";
import { consumeShareTarget } from "@/lib/quick-capture";

/**
 * Creating stickies from the dashboard (compose, Drive uploads, screenshots,
 * saved links). Split out of the dashboard route to respect the 600-line
 * lint; the route supplies stateful deps (postBoard, page assignment).
 */

export type DashboardCreateDeps = {
  ready: boolean;
  existingCount: number;
  postBoard: (body: { notes: unknown[]; deleted: string[] }) => Promise<boolean>;
  onCreated: (clientKey: string) => void;
  upload: (file: File) => Promise<UploadedScyllaFile | null>;
};

export type UploadedScyllaFile = {
  mediaId: number;
  classification: UploadClassification;
};

export type StickyMediaFields = {
  image_media_id?: number | null;
  audio_media_id?: number | null;
  // Overrides the today date quick-capture notes are built with.
  date?: string | null;
};

export type InitialUrlParams = {
  tab: string | null;
  filter: string | null;
  appView: DashboardAppView | null;
  pageId: string | null;
  sharedText: string;
};

/**
 * Initial dashboard URL params, read once on mount (the route initializes
 * the same fields to SSR-safe defaults so hydration matches). Also consumes
 * the PWA share-target params into `sharedText` (cleaning the URL).
 */
export function readInitialUrlParams(): InitialUrlParams {
  try {
    const params = new URLSearchParams(window.location.search);
    return {
      tab: params.get("tab"),
      filter: params.get("filter"),
      appView: parseAppView(params.get("view")),
      pageId: params.get("page"),
      sharedText: consumeShareTarget(),
    };
  } catch {
    return { tab: null, filter: null, appView: null, pageId: null, sharedText: "" };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Rewrite one sticky's text through a transform (task ☐/☑, important ★). */
export async function toggleNoteText(
  deps: {
    postBoard: DashboardCreateDeps["postBoard"];
    setBusy: (busy: boolean) => void;
    setNotice: (notice: string | null) => void;
  },
  note: BoardNoteLike,
  transform: (text: string) => string,
  messages: { done: string; fail: string },
 ): Promise<boolean> {
  deps.setBusy(true);
  deps.setNotice(null);
  const updated = { ...noteToPayload(note, note.client_key), text: transform(note.text ?? "") };
  const ok = await deps.postBoard({ notes: [updated], deleted: [] });
  deps.setBusy(false);
  deps.setNotice(ok ? messages.done : messages.fail);
  return ok;
}

/** Save a voice transcript / image-text block onto a sticky (searchable words). */
export async function saveNoteMediaText(
  deps: {
    postBoard: DashboardCreateDeps["postBoard"];
    setBusy: (busy: boolean) => void;
    setNotice: (notice: string | null) => void;
  },
  note: BoardNoteLike,
  kind: MediaTextKind,
  mediaText: string,
): Promise<boolean> {
  return toggleNoteText(deps, note, (text) => withMediaText(text, kind, mediaText), {
    done:
      kind === "transcript"
        ? "Transcript saved \u2014 this voice note is now searchable by its words."
        : "Image text saved \u2014 this sticky is now searchable by those words.",
    fail: "Could not save the searchable text. Try again from the board.",
  });
}

/** Save an explicit note title (SQLite-mode field; shown over the derived one). */
export async function saveNoteTitle(
  deps: {
    postBoard: DashboardCreateDeps["postBoard"];
    setBusy: (busy: boolean) => void;
    setNotice: (notice: string | null) => void;
  },
  note: BoardNoteLike,
  title: string,
): Promise<boolean> {
  deps.setBusy(true);
  deps.setNotice(null);
  const updated = { ...noteToPayload(note, note.client_key), title: title.trim().slice(0, 200) };
  const ok = await deps.postBoard({ notes: [updated], deleted: [] });
  deps.setBusy(false);
  deps.setNotice(ok ? "Title saved." : "Could not save the title. Try again from the board.");
  return ok;
}

/** Append a 📝 annotation line to the sticky text (PDF/document notes). */
export async function appendNoteAnnotation(
  deps: {
    postBoard: DashboardCreateDeps["postBoard"];
    setBusy: (busy: boolean) => void;
    setNotice: (notice: string | null) => void;
  },
  note: BoardNoteLike,
  text: string,
): Promise<boolean> {
  const clean = text.trim().slice(0, 500);
  if (!clean) return false;
  return toggleNoteText(deps, note, (t) => `${t.replace(/\s+$/, "")}\n📝 ${clean}`, {
    done: "Annotation added.",
    fail: "Could not add the annotation. Try again.",
  });
}

async function postTag(path: string, body: { client_key: string; tag: string }): Promise<boolean> {
  try {
    const response = await fetch(path, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return response.ok;
  } catch {
    // Offline: queue the tag write; it flushes on the next online moment.
    return isOfflineNow() && enqueueOutbox(path, body);
  }
}

/** Proper-tag assignment (SQLite mode today; Phase 1 schema in Supabase mode). */
export async function assignTagToNote(clientKey: string, tag: string): Promise<boolean> {
  return postTag("/api/note-tags", { client_key: clientKey, tag });
}

export async function removeTagFromNote(clientKey: string, tag: string): Promise<boolean> {
  return postTag("/api/note-tags/remove", { client_key: clientKey, tag });
}

/**
 * When a recurring task is completed, spawn its next occurrence as a fresh
 * ☐ sticky (due advanced, same page assignment when known) and say so.
 * Returns true when a follow-up sticky was created.
 */
export async function spawnNextOccurrence(
  deps: DashboardCreateDeps & { setNotice: (notice: string | null) => void },
  note: BoardNoteLike,
  today: string,
  assignToPage: (clientKey: string, pageId: string) => void,
  assignments: Record<string, string>,
): Promise<boolean> {
  const recurrence = parseRecurrence(note.text ?? "");
  if (!recurrence) return false;
  const nextDue = nextRecurrenceDate(parseTaskDue(note) ?? today, recurrence, today);
  const key = await createDashboardSticky(deps, recurrenceSpawnText(note.text ?? "", nextDue), {}, note.color ?? undefined);
  if (!key) return false;
  const pageId = assignments[note.client_key];
  if (pageId) assignToPage(key, pageId);
  deps.setNotice(`Done ✓ Next occurrence added for ${nextDue} — repeats ${recurrenceLabel(recurrence)}.`);
  return true;
}

/** Save a Contacts-form entry as a contact sticky. */
export async function saveContactToBoard(input: ContactInput, deps: DashboardCreateDeps): Promise<boolean> {
  return (await createDashboardSticky(deps, contactNoteText(input))) !== null;
}

/** Save one journal entry: update its sticky, or create the dated entry. */
export async function saveJournalEntry(
  deps: DashboardCreateDeps & { setBusy: (busy: boolean) => void; setNotice: (notice: string | null) => void },
  existing: BoardNoteLike | null,
  dateISO: string,
  body: string,
): Promise<boolean> {
  const text = journalEntryText(body, dateISO);
  if (existing)
    return toggleNoteText({ postBoard: deps.postBoard, setBusy: deps.setBusy, setNotice: deps.setNotice }, existing, () => text, {
      done: "Journal entry saved.", fail: "Could not save the journal entry. Try again from the board.",
    });
  const key = await createDashboardSticky(deps, text, { date: dateISO }, "#e6d7ff");
  deps.setNotice(key ? `Journal entry saved for ${dateISO}.` : "Could not save the journal entry. Try again from the board.");
  return key !== null;
}

/** Save a new verse sticky (it becomes a flashcard). */
export async function saveVerseToBoard(input: VerseInput, deps: DashboardCreateDeps): Promise<boolean> {
  return (await createDashboardSticky(deps, verseNoteText(input), {}, "#fff3a6")) !== null;
}

/** Duplicate a sticky (offset copy, keeps its image). */
export async function duplicateSticky(
  deps: Pick<DashboardCreateDeps, "postBoard">,
  note: BoardNoteLike,
): Promise<boolean> {
  const base = noteToPayload(note, newClientKey());
  const copy = { ...base, x: base.x + 24, y: base.y + 24, image_media_id: note.image_media_id ?? null };
  return deps.postBoard({ notes: [copy], deleted: [] });
}

/** Upload one file through the media API (signed PUT), like the board does. */
export async function uploadScyllaFile(file: File): Promise<UploadedScyllaFile | null> {
  const classification = classifyUpload({ name: file.name, type: file.type });
  const mime = file.type || fallbackMimeForName(file.name);
  try {
    const response = await fetch("/api/media/upload", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: classification.uploadKind,
        filename: file.name,
        mime,
        size: file.size,
      }),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok || !isRecord(payload))
      return null;
    const mediaId = payload["media_id"];
    const uploadUrl = payload["upload_url"];
    if (typeof mediaId !== "number" || typeof uploadUrl !== "string")
      return null;
    const put = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": mime },
      body: file,
    });
    return put.ok ? { mediaId, classification } : null;
  } catch {
    return null;
  }
}

function newClientKey(): string {
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Build a sticky with buildQuickCaptureNote (same placement/fields as the
 * compose box) and POST it. Returns the client key on success so callers can
 * assign it to the active page; deps.existingCount advances on success so
 * burst-created stickies don't stack on one spot.
 */
export async function createDashboardSticky(
  deps: DashboardCreateDeps,
  text: string,
  mediaFields: StickyMediaFields = {},
  color?: string,
): Promise<string | null> {
  if (!deps.ready)
    return null;
  const clientKey = newClientKey();
  const note = {
    ...buildQuickCaptureNote({ text, existingCount: deps.existingCount, clientKey }),
    ...mediaFields,
    ...(color ? { color } : {}),
  };
  const ok = await deps.postBoard({ notes: [note], deleted: [] });
  if (!ok)
    return null;
  deps.existingCount += 1;
  deps.onCreated(clientKey);
  return clientKey;
}

export async function uploadFilesToBoard(
  files: File[],
  deps: DashboardCreateDeps,
): Promise<{ saved: number; failures: string[] }> {
  let saved = 0;
  const failures: string[] = [];
  for (const file of files) {
    const uploaded = await deps.upload(file);
    if (!uploaded) {
      failures.push(file.name);
      continue;
    }
    const { mediaId, classification } = uploaded;
    const key =
      classification.category === "image"
        ? await createDashboardSticky(deps, file.name, { image_media_id: mediaId })
        : classification.category === "audio"
          ? await createDashboardSticky(deps, file.name, { audio_media_id: mediaId })
          : await createDashboardSticky(
              deps,
              driveFileText(file.name, mediaId, classification.category, file.type || fallbackMimeForName(file.name)),
            );
    if (key)
      saved += 1;
    else failures.push(file.name);
  }
  return { saved, failures };
}

/** Save picked screenshots as image stickies under one caption. */
export async function uploadScreenshotsToBoard(
  files: File[],
  caption: string,
  deps: DashboardCreateDeps,
): Promise<number> {
  const images = files.filter(
    (f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name),
  );
  let saved = 0;
  for (let i = 0; i < images.length; i += 1) {
    const file = images[i];
    if (!file)
      continue;
    const uploaded = await deps.upload(file);
    if (!uploaded || uploaded.classification.category !== "image")
      continue;
    const text = i === 0 ? caption : `${caption} (${i + 1})`;
    const key = await createDashboardSticky(deps, text, { image_media_id: uploaded.mediaId });
    if (key)
      saved += 1;
  }
  return saved;
}

/** Save a pasted link as a sticky (YouTube page "Add link"). */
export async function saveLinkToBoard(
  url: string,
  deps: DashboardCreateDeps,
): Promise<"saved" | "invalid" | "failed"> {
  if (!/^https?:\/\//i.test(url))
    return "invalid";
  const key = await createDashboardSticky(deps, url);
  return key ? "saved" : "failed";
}

/** Compose-box submit: save the quick-capture sticky with its picked color. */
export async function submitComposeSticky(
  deps: DashboardCreateDeps & {
    setBusy: (busy: boolean) => void;
    setNotice: (notice: string | null) => void;
  },
  text: string,
  color: string,
  date?: string,
): Promise<boolean> {
  deps.setBusy(true);
  deps.setNotice(null);
  const key = await createDashboardSticky(deps, text, date ? { date } : {}, color);
  deps.setBusy(false);
  if (key)
    deps.setNotice("Saved to your board. It will appear on the visual board.");
  else deps.setNotice("Could not save the sticky. Try again from the board.");
  return key !== null;
}

/** Move stickies to trash (board delete). */
export async function deleteStickyKeys(
  deps: {
    postBoard: DashboardCreateDeps["postBoard"];
    setBusy: (busy: boolean) => void;
    setNotice: (notice: string | null) => void;
  },
  keys: string[],
): Promise<boolean> {
  if (!keys.length)
    return false;
  deps.setBusy(true);
  const ok = await deps.postBoard({ notes: [], deleted: keys });
  deps.setBusy(false);
  if (ok)
    deps.setNotice(
      keys.length === 1
        ? "Moved to trash. Restore it from the board's Trash."
        : `Moved ${keys.length} stickies to trash.`,
    );
  else deps.setNotice("Could not delete. Try again from the board.");
  return ok;
}

/** Prompt for a new page name (sidebar "New page"); null = cancelled/empty. */
export function promptNewPageName(): string | null {
  const name = window.prompt(
    "Name your new page (use it as #tag in stickies to gather everything here):",
  );
  if (name === null)
    return null;
  const trimmed = name.trim();
  return trimmed || null;
}

/** Optional folder for the new page (sidebar grouping); "" = ungrouped. */
export function promptNewPageFolder(): string {
  const folder = window.prompt("Folder for this page (leave blank for no folder):", "");
  return folder === null ? "" : folder.trim().slice(0, 40);
}

/** Prompt to rename a page (sidebar ✎); null = cancelled/empty. */
export function promptRenamePage(current: string): string | null {
  const name = window.prompt("Rename page:", current);
  if (name === null) return null;
  const trimmed = name.trim();
  return trimmed || null;
}

/** Prompt for a page's folder while editing it; null = cancelled (keep current). */
export function promptEditPageFolder(current: string): string | null {
  const folder = window.prompt("Folder for this page (leave blank for no folder):", current);
  return folder === null ? null : folder.trim().slice(0, 40);
}

/** Prompt to rename a folder (sidebar ✎); null = cancelled/empty. */
export function promptRenameFolder(current: string): string | null {
  const name = window.prompt("Rename folder:", current);
  if (name === null) return null;
  const trimmed = name.trim();
  return trimmed || null;
}

/** Rename a Drive file sticky (its filename line); the stored file is untouched. */
export async function renameStickyFile(
  deps: { postBoard: DashboardCreateDeps["postBoard"]; setBusy: (busy: boolean) => void; setNotice: (notice: string | null) => void },
  note: BoardNoteLike,
  name: string,
): Promise<boolean> {
  return toggleNoteText(deps, note, (text) => renamedDriveFileText(text, name), {
    done: "File renamed.",
    fail: "Could not rename the file. Try again from the board.",
  });
}

/** Permanently delete one stored media blob (server refuses while other live stickies use it). */
export async function deleteMediaById(mediaId: number): Promise<boolean> {
  try {
    const response = await fetch(`/api/media/${mediaId}`, { method: "DELETE", credentials: "include" });
    return response.ok;
  } catch {
    return false;
  }
}

/** Delete a file sticky for good: trash the sticky, then remove its stored blob(s). */
export async function deleteStickyFile(
  deps: { postBoard: DashboardCreateDeps["postBoard"]; setBusy: (busy: boolean) => void; setNotice: (notice: string | null) => void },
  note: BoardNoteLike,
): Promise<boolean> {
  const ids = new Set<number>();
  const ref = parseDriveFileRef(note.text);
  if (ref) ids.add(ref.id);
  for (const id of [note.image_media_id, note.drawing_media_id, note.audio_media_id])
    if (typeof id === "number" && id > 0) ids.add(id);
  deps.setBusy(true);
  deps.setNotice(null);
  const ok = await deps.postBoard({ notes: [], deleted: [note.client_key] });
  if (ok) {
    for (const id of ids) await deleteMediaById(id);
    deps.setNotice("File deleted — the sticky is in Trash and the stored file was removed.");
  } else deps.setNotice("Could not delete the file. Try again from the board.");
  deps.setBusy(false);
  return ok;
}
