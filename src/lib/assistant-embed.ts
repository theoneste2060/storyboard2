/**
 * On-device embeddings via Transformers.js, lazy-loaded from CDN on first
 * use so the bundle stays lean and the offline shell keeps working without
 * it. The model (~23 MB, quantized) downloads once and is cached by the
 * browser; sticky texts never leave the device. Mirrors the ocr.ts lazy
 * pattern (Tesseract) used elsewhere in Scylla.
 */

type EmbeddingOutput = { tolist: () => number[][] };

type EmbeddingPipeline = (
  texts: string[],
  options: { pooling: "mean"; normalize: boolean },
) => Promise<EmbeddingOutput>;

type ProgressInfo = { status?: string; progress?: number };

type PipelineFactory = (
  task: string,
  model: string,
  options?: { progress_callback?: (info: ProgressInfo) => void },
) => Promise<EmbeddingPipeline>;

type TransformersEnv = { allowLocalModels?: boolean };

type TransformersLike = { pipeline: PipelineFactory; env: TransformersEnv };

const CDN_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/+esm";
const MODEL_ID = "Xenova/all-MiniLM-L6-v2";

let pipePromise: Promise<EmbeddingPipeline> | null = null;

export type EmbedProgress = (message: string) => void;

async function loadTransformers(): Promise<TransformersLike> {
  const specifier = CDN_URL;
  const loaded: TransformersLike = await import(/* @vite-ignore */ specifier);
  return loaded;
}

function getPipeline(onProgress?: EmbedProgress): Promise<EmbeddingPipeline> {
  if (pipePromise) return pipePromise;
  pipePromise = (async () => {
    const transformers = await loadTransformers();
    transformers.env.allowLocalModels = false;
    return transformers.pipeline("feature-extraction", MODEL_ID, {
      progress_callback: (info) => {
        if (!onProgress) return;
        if (info.status === "downloading" && typeof info.progress === "number") {
          onProgress(`Downloading semantic model… ${Math.round(info.progress)}% (one-time, ~23 MB)`);
        } else if (info.status === "loading") {
          onProgress("Loading semantic model…");
        }
      },
    });
  })().catch((error: unknown) => {
    pipePromise = null;
    throw error instanceof Error ? error : new Error("Semantic model failed to load.");
  });
  return pipePromise;
}

/** Embeds many texts at once (the pipeline batches efficiently). */
export async function embedTexts(
  texts: string[],
  onProgress?: EmbedProgress,
): Promise<number[][]> {
  if (texts.length === 0) return [];
  const pipeline = await getPipeline(onProgress);
  const output = await pipeline(texts, { pooling: "mean", normalize: true });
  return output.tolist();
}

/** Embeds a single text (the user's question). */
export async function embedText(text: string, onProgress?: EmbedProgress): Promise<number[]> {
  const vectors = await embedTexts([text], onProgress);
  return vectors[0] ?? [];
}
