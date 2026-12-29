/**
 * Drive-file text convention: a sticky uploaded through Scylla Drive stores
 * `drive-file:<mediaId>:<category>[:<mime>]` under its filename; the media
 * endpoint serves the bytes. Kept in its own module (dashboard.ts hit the
 * 600-line lint cap); re-exported from dashboard.ts for existing callers.
 */
export type DriveFileCategory = "image" | "audio" | "video" | "document" | "archive" | "other";

export type DriveFileRef = { id: number; category: DriveFileCategory; url: string; mime?: string };

const DRIVE_CATEGORIES: readonly DriveFileCategory[] = ["image", "audio", "video", "document", "archive", "other"];

function isDriveCategory(value: string): value is DriveFileCategory {
  return DRIVE_CATEGORIES.some((category) => category === value);
}

export function parseDriveFileRef(text?: string | null): DriveFileRef | null {
  const match = (text ?? "").match(/drive-file:(\d+):([a-z]+)(?::([^\s]+))?/i);
  if (!match)
    return null;
  const rawCategory = (match[2] ?? "").toLowerCase();
  const category: DriveFileCategory = isDriveCategory(rawCategory) ? rawCategory : "other";
  const mime = match[3]?.toLowerCase();
  return { id: Number(match[1]), category, url: `/api/media/${match[1]}`, ...(mime ? { mime } : {}) };
}

export function driveFileText(filename: string, mediaId: number, category: DriveFileCategory, mime?: string): string {
  const cleanMime = mime?.split(";")[0]?.trim().toLowerCase();
  const mimePart = cleanMime && /^[a-z0-9.+\-/]+$/.test(cleanMime) ? `:${cleanMime}` : "";
  return `${filename}\ndrive-file:${mediaId}:${category}${mimePart}`;
}
