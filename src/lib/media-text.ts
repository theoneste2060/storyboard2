/**
 * Searchable media text: voice notes and screenshots become findable by
 * their words without any schema change (same text-marker convention as
 * contacts / drive-file refs).
 *
 * A `transcript:` block (voice) or `text in image:` block (screenshot/photo)
 * is appended to the sticky text. Dashboard, board and server search already
 * match the full text, so the words are searchable everywhere; titles,
 * snippets and the reading view strip the block back out and show it in its
 * own editor instead. Mirrored in public/storyboard-text-tools.js.
 */

export type MediaTextKind = "transcript" | "image-text";

export type MediaTextNoteLike = {
  text?: string | null;
  audio_url?: string | null;
  audio_media_id?: number | null;
  image_url?: string | null;
  image_media_id?: number | null;
};

export type ParsedMediaText = { kind: MediaTextKind; text: string };

const MEDIA_TEXT_MARKER = /^\s*(transcript|text in image):\s?(.*)$/i;

function mediaTextMarkerOf(line: string): { kind: MediaTextKind; rest: string } | null {
  const match = MEDIA_TEXT_MARKER.exec(line);
  if (!match) return null;
  return {
    kind: (match[1] ?? "").toLowerCase() === "transcript" ? "transcript" : "image-text",
    rest: (match[2] ?? "").trim(),
  };
}

/** Sticky text with any transcript / text-in-image block removed (block runs to the end). */
export function stripMediaTextBlock(text: string): string {
  const lines = text.split(/\r?\n/);
  const index = lines.findIndex((line) => mediaTextMarkerOf(line) !== null);
  if (index < 0) return text;
  return lines.slice(0, index).join("\n").trimEnd();
}

/** The transcript / image-text block of a sticky, when one is present. */
export function parseMediaText(note: MediaTextNoteLike): ParsedMediaText | null {
  const lines = (note.text ?? "").split(/\r?\n/);
  const index = lines.findIndex((line) => mediaTextMarkerOf(line) !== null);
  if (index < 0) return null;
  const marker = mediaTextMarkerOf(lines[index] ?? "");
  if (!marker) return null;
  const parts = [marker.rest, ...lines.slice(index + 1).map((l) => l.trim())].filter(Boolean);
  return { kind: marker.kind, text: parts.join("\n").trim() };
}

/** Which searchable-text block belongs on this sticky (voice wins over image). */
export function mediaTextKindForNote(note: MediaTextNoteLike): MediaTextKind | null {
  if (note.audio_url || note.audio_media_id) return "transcript";
  if (note.image_url || note.image_media_id) return "image-text";
  return null;
}

export function hasMediaText(note: MediaTextNoteLike): boolean {
  return Boolean(parseMediaText(note)?.text.trim());
}

/**
 * Sticky text with the media-text block replaced: visible text first, then
 * the marker block. Clearing the words removes the block entirely.
 */
export function withMediaText(text: string, kind: MediaTextKind, mediaText: string): string {
  const visible = stripMediaTextBlock(text).trimEnd();
  const clean = mediaText.trim();
  if (!clean) return visible;
  const marker = kind === "transcript" ? "transcript:" : "text in image:";
  return visible ? `${visible}\n\n${marker}\n${clean}` : `${marker}\n${clean}`;
}
