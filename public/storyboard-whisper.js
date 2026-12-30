/**
 * On-device Whisper speech-to-text (Transformers.js), lazy-loaded from CDN
 * on first use — same pattern as the dashboard's Tesseract OCR and the
 * embedding model. The multilingual whisper-tiny model (~40 MB, quantized)
 * downloads once and is cached by the browser; voice audio never leaves the
 * device. Shared by the board (auto-transcribe after recording) and the
 * dashboard reading view (typed wrapper in src/lib/whisper.ts).
 */
const CDN_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3/+esm";
const MODEL_ID = "Xenova/whisper-tiny";
const MAX_TRANSCRIPT_CHARS = 20000;

let pipePromise = null;

/** Normalizes raw Whisper output into transcript text (null when empty). */
export function formatTranscript(raw) {
    if (typeof raw !== "string") return null;
    const clean = raw.replace(/\s+/g, " ").trim().slice(0, MAX_TRANSCRIPT_CHARS);
    return clean || null;
}

function loadPipeline(onProgress) {
    if (pipePromise) return pipePromise;
    pipePromise = (async function () {
        const specifier = CDN_URL;
        const transformers = await import(/* @vite-ignore */ specifier);
        transformers.env.allowLocalModels = false;
        return transformers.pipeline("automatic-speech-recognition", MODEL_ID, {
            dtype: "q8",
            progress_callback: function (info) {
                if (!onProgress || !info) return;
                if (info.status === "downloading" && typeof info.progress === "number")
                    onProgress("Downloading speech model… " + Math.round(info.progress) + "% (one-time, ~40 MB)");
                else if (info.status === "loading") onProgress("Loading speech model…");
            },
        });
    })().catch(function (err) {
        pipePromise = null;
        throw err instanceof Error ? err : new Error("Speech model failed to load.");
    });
    return pipePromise;
}

/**
 * Transcribes an audio Blob (or URL/data-URL string) to text.
 * Resolves to the cleaned transcript, or null when no speech was heard.
 */
export async function transcribeAudio(source, onProgress) {
    const pipe = await loadPipeline(onProgress);
    const isBlob = typeof Blob !== "undefined" && source instanceof Blob;
    const url = isBlob ? URL.createObjectURL(source) : source;
    try {
        if (onProgress) onProgress("Transcribing voice note…");
        const out = await pipe(url, { chunk_length_s: 30, stride_length_s: 5 });
        return formatTranscript(out && out.text);
    } finally {
        if (isBlob) URL.revokeObjectURL(url);
    }
}

/* The dashboard (React) loads this file via a script tag — Vite forbids
 * importing /public files from source — and reads the engine off window,
 * the same pattern ocr.ts uses for Tesseract. Board code uses the ES
 * exports above directly. */
if (typeof globalThis !== "undefined") {
    globalThis.__scyllaWhisper = { transcribeAudio: transcribeAudio, formatTranscript: formatTranscript };
}
