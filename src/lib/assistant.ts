import { noteTitle, type BoardNoteLike } from "./dashboard";

/**
 * "Ask my board" assistant — pure logic shared by the browser UI and the
 * server route. Embeddings are computed on-device (Transformers.js); this
 * module owns ranking, context packing and prompt building so both sides
 * agree on shapes and caps. No DOM, no network.
 */

export type AssistantContextNote = {
  key: string;
  title: string;
  text: string;
  date: string;
};

export type ScoredKey = { key: string; score: number };

export const ASSISTANT_MAX_QUESTION = 1000;
export const ASSISTANT_MAX_CONTEXT = 6;
export const ASSISTANT_MAX_CHARS = 900;
export const ASSISTANT_TOP_K = 6;

/** Normalizes a user question; null when there is nothing to ask. */
export function sanitizeQuestion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ").slice(0, ASSISTANT_MAX_QUESTION);
  return cleaned.length > 0 ? cleaned : null;
}

/** The text that represents a sticky for embedding/search: title, tags, body. */
export function noteSearchText(note: BoardNoteLike): string {
  const parts = [note.title ?? "", ...(note.tags ?? []), note.text ?? ""];
  return parts.map((p) => p.trim()).filter((p) => p.length > 0).join("\n").slice(0, 4000);
}

/** Cheap stable fingerprint so unchanged notes keep their cached embedding. */
export function textHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return `${text.length}:${hash}`;
}

/** Cosine similarity in [−1, 1]; 0 for empty/zero vectors. */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const length = Math.min(a.length, b.length);
  if (length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < length; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Ranks cached embeddings against the question vector (positive scores only). */
export function rankByVector(
  query: readonly number[],
  entries: { key: string; vector: readonly number[] }[],
  topK = ASSISTANT_TOP_K,
): ScoredKey[] {
  return entries
    .map((entry) => ({ key: entry.key, score: cosineSimilarity(query, entry.vector) }))
    .filter((scored) => scored.score > 0)
    .toSorted((x, y) => y.score - x.score)
    .slice(0, topK);
}

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "is", "are", "was", "were",
  "what", "when", "where", "who", "how", "much", "many", "did", "does", "do", "i", "my", "me",
  "it", "this", "that", "with", "about", "tell", "show", "find", "please",
]);

/** Lowercased unicode word tokens without stopwords (keyword fallback). */
export function tokenize(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return matches.filter((token) => token.length > 1 && !STOPWORDS.has(token));
}

/** Offline fallback ranking when the embedding model cannot load: term overlap. */
export function keywordRank(
  question: string,
  notes: { key: string; text: string }[],
  topK = ASSISTANT_TOP_K,
): ScoredKey[] {
  const terms = [...new Set(tokenize(question))];
  if (terms.length === 0) return [];
  return notes
    .map((note) => {
      const haystack = ` ${note.text.toLowerCase()} `;
      let hits = 0;
      for (const term of terms) {
        if (haystack.includes(term)) hits += 1;
      }
      return { key: note.key, score: hits };
    })
    .filter((scored) => scored.score > 0)
    .toSorted((x, y) => y.score - x.score || x.key.localeCompare(y.key))
    .slice(0, topK)
    .map((scored) => ({ key: scored.key, score: scored.score / terms.length }));
}

/** Picks the ranked notes (in rank order) as a capped LLM context payload. */
export function packContext(notes: BoardNoteLike[], keys: string[]): AssistantContextNote[] {
  const byKey = new Map(notes.map((note) => [note.client_key, note]));
  const context: AssistantContextNote[] = [];
  for (const key of keys) {
    if (context.length >= ASSISTANT_MAX_CONTEXT) break;
    const note = byKey.get(key);
    if (!note) continue;
    context.push({
      key: note.client_key,
      title: noteTitle(note),
      text: noteSearchText(note).slice(0, ASSISTANT_MAX_CHARS),
      date: note.date ?? "",
    });
  }
  return context;
}

function fieldOf(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? Reflect.get(value, key) : undefined;
}

function stringField(value: unknown, key: string): string {
  const field = fieldOf(value, key);
  return typeof field === "string" ? field : "";
}

/** Server-side sanitizer for the client-supplied context (treat as hostile). */
export function sanitizeContext(value: unknown): AssistantContextNote[] {
  if (!Array.isArray(value)) return [];
  const context: AssistantContextNote[] = [];
  for (const item of value) {
    if (context.length >= ASSISTANT_MAX_CONTEXT) break;
    const text = stringField(item, "text").trim().slice(0, ASSISTANT_MAX_CHARS);
    if (!text) continue;
    context.push({
      key: stringField(item, "key").slice(0, 80),
      title: stringField(item, "title").trim().slice(0, 120),
      text,
      date: stringField(item, "date").slice(0, 20),
    });
  }
  return context;
}

/** Provider-agnostic chat prompt: answer only from the given stickies. */
export function buildPrompt(
  question: string,
  context: AssistantContextNote[],
): { system: string; user: string } {
  const system =
    "You are the Scylla board assistant. Answer only from the stickies provided below. " +
    "If the answer is not in them, say plainly that none of the stickies cover it. " +
    "Be concise and friendly, and mention titles or dates when they help.";
  if (context.length === 0) {
    return {
      system,
      user: `None of my stickies match this question yet.\n\nQuestion: ${question}\n\nSay that none of my stickies cover this yet, briefly.`,
    };
  }
  const blocks = context.map((note, index) => {
    const heading = `--- Sticky ${index + 1}${note.title ? `: ${note.title}` : ""}${note.date ? ` (${note.date})` : ""} ---`;
    return `${heading}\n${note.text}`;
  });
  return { system, user: `My stickies:\n\n${blocks.join("\n\n")}\n\nQuestion: ${question}` };
}
