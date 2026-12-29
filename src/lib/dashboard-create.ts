import {
  buildQuickCaptureNote,
  classifyUpload,
  contactNoteText,
  driveFileText,
  fallbackMimeForName,
  noteToPayload,
  type BoardNoteLike,
  type ContactInput,
  type UploadClassification,
} from "@/lib/dashboard";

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
};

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
): Promise<void> {
  deps.setBusy(true);
  deps.setNotice(null);
  const updated = { ...noteToPayload(note, note.client_key), text: transform(note.text ?? "") };
  const ok = await deps.postBoard({ notes: [updated], deleted: [] });
  deps.setBusy(false);
  deps.setNotice(ok ? messages.done : messages.fail);
}

/** Save a Contacts-form entry as a contact sticky. */
export async function saveContactToBoard(input: ContactInput, deps: DashboardCreateDeps): Promise<boolean> {
  return (await createDashboardSticky(deps, contactNoteText(input))) !== null;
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
): Promise<string | null> {
  if (!deps.ready)
    return null;
  const clientKey = newClientKey();
  const note = {
    ...buildQuickCaptureNote({ text, existingCount: deps.existingCount, clientKey }),
    ...mediaFields,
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
              driveFileText(file.name, mediaId, classification.category),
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
