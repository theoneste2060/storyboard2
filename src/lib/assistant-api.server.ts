import {
  buildPrompt,
  sanitizeContext,
  sanitizeQuestion,
  type AssistantContextNote,
} from "./assistant";

/**
 * Server half of the "Ask my board" assistant. The browser embeds stickies
 * locally and sends only the top matches as context; this module calls a
 * free-tier chat API (Groq, Gemini or OpenRouter) with a server-held key.
 * With no key configured it degrades to search-only mode (the UI still
 * shows the ranked stickies). Provider-agnostic: swap via env vars
 * SCYLLA_AI_PROVIDER / SCYLLA_AI_MODEL / GROQ_API_KEY / GEMINI_API_KEY /
 * GOOGLE_API_KEY / OPENROUTER_API_KEY.
 */

export type AiProviderId = "groq" | "gemini" | "openrouter";

export type AiConfig = { provider: AiProviderId; apiKey: string; model: string };

export type AiEnv = Record<string, string | undefined>;

export type AiFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export class AiCallError extends Error {
  readonly kind: "timeout" | "provider-error" | "bad-response";
  constructor(kind: "timeout" | "provider-error" | "bad-response", message: string) {
    super(message);
    this.kind = kind;
  }
}

const DEFAULT_MODELS: Record<AiProviderId, string> = {
  groq: "openai/gpt-oss-20b",
  gemini: "gemini-3.5-flash-lite",
  openrouter: "openrouter/free",
};

const PROVIDER_ORDER: AiProviderId[] = ["groq", "gemini", "openrouter"];
const TIMEOUT_MS = 25_000;
const MAX_ANSWER_CHARS = 4000;

/** Picks the chat provider from env: explicit override, else first key found. */
export function resolveAiConfig(env: AiEnv): AiConfig | null {
  const override = (env["SCYLLA_AI_PROVIDER"] ?? "").trim().toLowerCase();
  const keys: Record<AiProviderId, string | undefined> = {
    groq: env["GROQ_API_KEY"] ?? env["SCYLLA_GROQ_API_KEY"],
    gemini: env["GEMINI_API_KEY"] ?? env["GOOGLE_API_KEY"] ?? env["SCYLLA_GEMINI_API_KEY"],
    openrouter: env["OPENROUTER_API_KEY"] ?? env["SCYLLA_OPENROUTER_API_KEY"],
  };
  const order: AiProviderId[] =
    override === "groq" || override === "gemini" || override === "openrouter"
      ? [override]
      : PROVIDER_ORDER;
  for (const provider of order) {
    const apiKey = (keys[provider] ?? "").trim();
    if (apiKey) {
      return { provider, apiKey, model: (env["SCYLLA_AI_MODEL"] ?? "").trim() || DEFAULT_MODELS[provider] };
    }
  }
  return null;
}

function serverEnv(): AiEnv {
  const proc = (globalThis as { process?: { env?: AiEnv } }).process;
  return proc?.env ?? {};
}

type ProviderRequest = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

/** Builds the provider-native HTTP request for a chat prompt. */
export function buildProviderRequest(
  config: AiConfig,
  system: string,
  user: string,
): ProviderRequest {
  const json = { "Content-Type": "application/json" };
  if (config.provider === "gemini") {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`,
      headers: { ...json, "x-goog-api-key": config.apiKey },
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: 700, temperature: 0.3 },
      },
    };
  }
  const url =
    config.provider === "groq"
      ? "https://api.groq.com/openai/v1/chat/completions"
      : "https://openrouter.ai/api/v1/chat/completions";
  const headers: Record<string, string> = { ...json, Authorization: `Bearer ${config.apiKey}` };
  if (config.provider === "openrouter") headers["X-Title"] = "Scylla Assistant";
  return {
    url,
    headers,
    body: {
      model: config.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      max_tokens: 700,
      temperature: 0.3,
    },
  };
}

function fieldOf(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? Reflect.get(value, key) : undefined;
}

function firstString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Extracts the answer text from a provider response payload (null if absent). */
export function parseProviderAnswer(provider: AiProviderId, payload: unknown): string | null {
  let text = "";
  if (provider === "gemini") {
    const candidates = fieldOf(payload, "candidates");
    const first = Array.isArray(candidates) ? candidates[0] : undefined;
    const parts = fieldOf(fieldOf(first, "content"), "parts");
    if (Array.isArray(parts)) {
      text = parts.map((part) => firstString(fieldOf(part, "text"))).filter(Boolean).join("");
    }
  } else {
    const choices = fieldOf(payload, "choices");
    const first = Array.isArray(choices) ? choices[0] : undefined;
    text = firstString(fieldOf(fieldOf(first, "message"), "content"));
  }
  const cleaned = text.trim().slice(0, MAX_ANSWER_CHARS);
  return cleaned.length > 0 ? cleaned : null;
}

const defaultFetch: AiFetch = async (url, init) => {
  const response = await fetch(url, init);
  return { ok: response.ok, status: response.status, json: () => response.json() };
};

/** Calls the configured provider with a hard timeout; typed errors on failure. */
export async function askAi(
  config: AiConfig,
  question: string,
  context: AssistantContextNote[],
  fetchFn: AiFetch = defaultFetch,
): Promise<{ answer: string; provider: AiProviderId; model: string }> {
  const { system, user } = buildPrompt(question, context);
  const request = buildProviderRequest(config, system, user);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let response: Awaited<ReturnType<AiFetch>>;
  try {
    response = await fetchFn(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: controller.signal,
    });
  } catch (error) {
    const aborted = error instanceof Error && (error.name === "AbortError" || controller.signal.aborted);
    throw new AiCallError(aborted ? "timeout" : "provider-error", "AI provider request failed.");
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    throw new AiCallError("provider-error", `AI provider answered HTTP ${response.status}.`);
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AiCallError("bad-response", "AI provider returned unreadable JSON.");
  }
  const answer = parseProviderAnswer(config.provider, payload);
  if (!answer) throw new AiCallError("bad-response", "AI provider returned no answer text.");
  return { answer, provider: config.provider, model: config.model };
}

export type AssistantReply = { status: number; payload: Record<string, unknown> };

/**
 * Shared POST /api/assistant handler (auth is enforced by the calling API
 * module before this runs). Degrades to search-only mode without a key.
 */
export async function handleAssistant(
  body: Record<string, unknown>,
  options: { env?: AiEnv; fetchFn?: AiFetch } = {},
): Promise<AssistantReply> {
  const question = sanitizeQuestion(body["question"]);
  if (!question) {
    return {
      status: 400,
      payload: { data: 0, error: "Ask a question first (up to 1000 characters)." },
    };
  }
  const context = sanitizeContext(body["context"]);
  const config = resolveAiConfig(options.env ?? serverEnv());
  if (!config) {
    return {
      status: 200,
      payload: { data: 1, answer: null, provider: null, model: null, mode: "search-only" },
    };
  }
  try {
    const result = await askAi(config, question, context, options.fetchFn ?? defaultFetch);
    return {
      status: 200,
      payload: { data: 1, answer: result.answer, provider: result.provider, model: result.model, mode: "ai" },
    };
  } catch (error) {
    if (error instanceof AiCallError && error.kind === "timeout") {
      return {
        status: 504,
        payload: { data: 0, error: "The AI service took too long — try again.", answer: null, mode: "search-only" },
      };
    }
    return {
      status: 502,
      payload: { data: 0, error: "AI service unavailable right now.", answer: null, mode: "search-only" },
    };
  }
}
