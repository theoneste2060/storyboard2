import { describe, expect, it } from "vitest";
import {
  buildPrompt,
  cosineSimilarity,
  keywordRank,
  packContext,
  rankByVector,
  sanitizeContext,
  sanitizeQuestion,
  textHash,
  tokenize,
} from "@/lib/assistant";
import {
  AiCallError,
  askAi,
  buildProviderRequest,
  handleAssistant,
  parseProviderAnswer,
  resolveAiConfig,
  type AiFetch,
} from "@/lib/assistant-api.server";

const note = (over: Record<string, unknown>) => ({
  client_key: "n1",
  text: "hello",
  ...over,
});

const okFetch = (payload: unknown): AiFetch => async () => ({
  ok: true,
  status: 200,
  json: async () => payload,
});

const http500Fetch: AiFetch = async () => ({ ok: false, status: 500, json: async () => ({}) });

const abortingFetch: AiFetch = async () => {
  const error = new Error("aborted");
  error.name = "AbortError";
  throw error;
};

const failingFetch: AiFetch = async () => ({ ok: false, status: 429, json: async () => ({}) });

describe("assistant pure logic", () => {
  it("sanitizes questions (trim, collapse, cap, empty → null)", () => {
    expect(sanitizeQuestion("  how   much?  ")).toBe("how much?");
    expect(sanitizeQuestion("   ")).toBeNull();
    expect(sanitizeQuestion(42)).toBeNull();
    expect(sanitizeQuestion(undefined)).toBeNull();
    expect(sanitizeQuestion("x".repeat(1500))?.length).toBe(1000);
  });

  it("hashes text stably and distinguishes changes", () => {
    expect(textHash("abc")).toBe(textHash("abc"));
    expect(textHash("abc")).not.toBe(textHash("abd"));
    expect(textHash("")).toBe("0:5381");
  });

  it("computes cosine similarity with degenerate guards", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([1, 1], [-1, -1])).toBeCloseTo(-1);
    expect(cosineSimilarity([], [1])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
    expect(cosineSimilarity([3, 4], [4, 3, 99])).toBeCloseTo(24 / 25);
  });

  it("ranks vectors descending, filters non-positive, respects topK", () => {
    const ranked = rankByVector(
      [1, 0],
      [
        { key: "exact", vector: [1, 0] },
        { key: "close", vector: [0.9, 0.1] },
        { key: "orth", vector: [0, 1] },
        { key: "opposite", vector: [-1, 0] },
      ],
      6,
    );
    expect(ranked.map((r) => r.key)).toEqual(["exact", "close"]);
    expect(ranked[0]?.score).toBeCloseTo(1);
    expect(rankByVector([1, 0], [{ key: "a", vector: [1, 1] }], 0)).toEqual([]);
  });

  it("tokenizes without stopwords and keeps unicode words", () => {
    expect(tokenize("What did I spend on the car?")).toEqual(["spend", "car"]);
    expect(tokenize("Voyage à Bigogwe na bike")).toContain("bigogwe");
    expect(tokenize("a i")).toEqual([]);
  });

  it("keyword fallback ranks by term overlap deterministically", () => {
    const ranked = keywordRank("car repair cost", [
      { key: "b", text: "nothing about vehicles" },
      { key: "a", text: "The car repair cost 450k at the garage" },
      { key: "c", text: "car wash day" },
    ]);
    expect(ranked.map((r) => r.key)).toEqual(["a", "c"]);
    expect(ranked[0]?.score).toBe(1);
    expect(keywordRank("zzzqqq", [{ key: "a", text: "hello" }])).toEqual([]);
  });

  it("packs context in rank order with caps and fallback titles", () => {
    const notes = [
      note({ client_key: "k2", text: "second note body" }),
      note({ client_key: "k1", title: "Budget", text: "x".repeat(2000) }),
    ];
    const context = packContext(notes, ["k1", "missing", "k2"]);
    expect(context.map((c) => c.key)).toEqual(["k1", "k2"]);
    expect(context[0]?.title).toBe("Budget");
    expect(context[0]?.text.length).toBe(900);
    expect(context[1]?.title).toBe("second note body");
  });

  it("sanitizes untrusted context (count + char caps, skips junk)", () => {
    const items: unknown[] = Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, text: `note ${i} ${"y".repeat(2000)}` }));
    items.push(null);
    items.push({ key: "empty", text: "   " });
    const context = sanitizeContext(items);
    expect(context.length).toBe(6);
    expect(context[0]?.text.length).toBe(900);
    expect(sanitizeContext("nope")).toEqual([]);
  });

  it("builds a grounded prompt and an honest empty-context prompt", () => {
    const prompt = buildPrompt("cost?", [{ key: "k", title: "Garage", text: "450k", date: "2026-12-01" }]);
    expect(prompt.system.toLowerCase()).toContain("answer only from the stickies");
    expect(prompt.user).toContain("Garage (2026-12-01)");
    expect(prompt.user).toContain("Question: cost?");
    const empty = buildPrompt("cost?", []);
    expect(empty.user).toContain("none of my stickies cover this yet");
  });
});

describe("provider config resolution", () => {
  it("returns null with no keys", () => {
    expect(resolveAiConfig({})).toBeNull();
    expect(resolveAiConfig({ GROQ_API_KEY: "  " })).toBeNull();
  });

  it("detects groq, then gemini (incl. GOOGLE_API_KEY), then openrouter", () => {
    expect(resolveAiConfig({ GROQ_API_KEY: "g" })?.provider).toBe("groq");
    expect(resolveAiConfig({ GEMINI_API_KEY: "g" })?.provider).toBe("gemini");
    expect(resolveAiConfig({ GOOGLE_API_KEY: "g" })?.provider).toBe("gemini");
    expect(resolveAiConfig({ OPENROUTER_API_KEY: "g" })?.provider).toBe("openrouter");
    expect(resolveAiConfig({ GEMINI_API_KEY: "x", GROQ_API_KEY: "y" })?.provider).toBe("groq");
    expect(resolveAiConfig({ SCYLLA_GROQ_API_KEY: "g" })?.provider).toBe("groq");
  });

  it("honors provider + model overrides", () => {
    const forced = resolveAiConfig({
      SCYLLA_AI_PROVIDER: "gemini",
      SCYLLA_AI_MODEL: "custom-model",
      GROQ_API_KEY: "g1",
      GEMINI_API_KEY: "g2",
    });
    expect(forced).toEqual({ provider: "gemini", apiKey: "g2", model: "custom-model" });
    expect(resolveAiConfig({ SCYLLA_AI_PROVIDER: "gemini", GROQ_API_KEY: "g" })).toBeNull();
    expect(resolveAiConfig({ GROQ_API_KEY: "g" })?.model).toBe("openai/gpt-oss-20b");
  });
});

describe("provider request/response shapes", () => {
  it("builds Groq + OpenRouter chat-completions requests", () => {
    const groq = buildProviderRequest({ provider: "groq", apiKey: "k", model: "m1" }, "sys", "usr");
    expect(groq.url).toContain("api.groq.com");
    expect(groq.headers["Authorization"]).toBe("Bearer k");
    expect(groq.body["model"]).toBe("m1");
    expect(groq.body["messages"]).toEqual([
      { role: "system", content: "sys" },
      { role: "user", content: "usr" },
    ]);
    const openrouter = buildProviderRequest(
      { provider: "openrouter", apiKey: "k", model: "openrouter/free" },
      "s",
      "u",
    );
    expect(openrouter.url).toContain("openrouter.ai");
    expect(openrouter.headers["X-Title"]).toBe("Scylla Assistant");
  });

  it("builds Gemini generateContent requests with the key header", () => {
    const gemini = buildProviderRequest({ provider: "gemini", apiKey: "gk", model: "gm" }, "sys", "usr");
    expect(gemini.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gm:generateContent");
    expect(gemini.headers["x-goog-api-key"]).toBe("gk");
    expect(gemini.body["systemInstruction"]).toEqual({ parts: [{ text: "sys" }] });
  });

  it("parses answers from all three provider shapes", () => {
    expect(parseProviderAnswer("groq", { choices: [{ message: { content: " 450k " } }] })).toBe("450k");
    expect(
      parseProviderAnswer("gemini", { candidates: [{ content: { parts: [{ text: "450" }, { text: "k" }, {}] } }] }),
    ).toBe("450k");
    expect(parseProviderAnswer("openrouter", { choices: [{ message: { content: "ok" } }] })).toBe("ok");
    expect(parseProviderAnswer("groq", { choices: [] })).toBeNull();
    expect(parseProviderAnswer("gemini", null)).toBeNull();
    expect(parseProviderAnswer("groq", "junk")).toBeNull();
  });
});

describe("askAi + handleAssistant", () => {
  it("answers via a stubbed Groq success", async () => {
    const result = await askAi(
      { provider: "groq", apiKey: "k", model: "m" },
      "cost?",
      [{ key: "k1", title: "", text: "450k", date: "" }],
      okFetch({ choices: [{ message: { content: "It cost 450k." } }] }),
    );
    expect(result.answer).toBe("It cost 450k.");
    expect(result.provider).toBe("groq");
  });

  it("maps HTTP failures to provider-error and aborts to timeout", async () => {
    await expect(
      askAi({ provider: "groq", apiKey: "k", model: "m" }, "q", [], http500Fetch),
    ).rejects.toMatchObject({ kind: "provider-error" });
    await expect(
      askAi({ provider: "gemini", apiKey: "k", model: "m" }, "q", [], abortingFetch),
    ).rejects.toBeInstanceOf(AiCallError);
    await expect(
      askAi({ provider: "gemini", apiKey: "k", model: "m" }, "q", [], abortingFetch),
    ).rejects.toMatchObject({ kind: "timeout" });
  });

  it("handleAssistant: 400 on empty question, search-only without a key", async () => {
    const bad = await handleAssistant({ question: "   " }, { env: {} });
    expect(bad.status).toBe(400);
    const noKey = await handleAssistant({ question: "cost?", context: [] }, { env: {} });
    expect(noKey.status).toBe(200);
    expect(noKey.payload["mode"]).toBe("search-only");
    expect(noKey.payload["answer"]).toBeNull();
  });

  it("handleAssistant: ai answer with key, graceful 502 on provider failure", async () => {
    const env = { GROQ_API_KEY: "test-key" };
    const ok = await handleAssistant(
      { question: "cost?", context: [{ key: "k1", text: "450k" }] },
      { env, fetchFn: okFetch({ choices: [{ message: { content: "450k." } }] }) },
    );
    expect(ok.status).toBe(200);
    expect(ok.payload["mode"]).toBe("ai");
    expect(ok.payload["answer"]).toBe("450k.");
    const down = await handleAssistant({ question: "cost?" }, { env, fetchFn: failingFetch });
    expect(down.status).toBe(502);
    expect(down.payload["mode"]).toBe("search-only");
    expect(down.payload["answer"]).toBeNull();
  });
});
