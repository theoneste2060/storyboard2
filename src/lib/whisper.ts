/**
 * Typed wrapper around the shared on-device Whisper engine
 * (public/storyboard-whisper.js, also used by the board for auto-transcribe
 * after recording). Vite forbids importing /public files from source, so
 * the engine is loaded with a script tag and read off `window` — the same
 * pattern ocr.ts uses for Tesseract. The model itself (~40 MB) downloads
 * once on first transcribe and is cached by the browser.
 */

type WhisperModule = {
  transcribeAudio: (
    source: Blob | string,
    onProgress?: (message: string) => void,
  ) => Promise<string | null>;
};

declare global {
  interface Window {
    __scyllaWhisper?: WhisperModule;
  }
}

const SCRIPT_URL = "/storyboard-whisper.js";

let modulePromise: Promise<WhisperModule> | null = null;

function loadWhisperModule(): Promise<WhisperModule> {
  if (window.__scyllaWhisper) return Promise.resolve(window.__scyllaWhisper);
  if (!modulePromise) {
    modulePromise = new Promise<WhisperModule>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_URL;
      script.type = "module";
      script.addEventListener("load", () => {
        if (window.__scyllaWhisper) resolve(window.__scyllaWhisper);
        else reject(new Error("Speech-to-text module did not initialize."));
      });
      script.addEventListener("error", () => {
        reject(new Error("Speech-to-text module failed to load — it needs an internet connection once."));
      });
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      modulePromise = null;
      throw error instanceof Error ? error : new Error("Speech-to-text module failed to load.");
    });
  }
  return modulePromise;
}

/**
 * Transcribes audio with on-device Whisper. Throws a friendly Error when no
 * speech is heard; progress messages describe model download/transcription.
 */
export async function transcribeAudioBlob(
  blob: Blob,
  onProgress?: (message: string) => void,
): Promise<string> {
  const whisper = await loadWhisperModule();
  const text = await whisper.transcribeAudio(blob, onProgress);
  if (!text) throw new Error("Whisper heard no speech in this voice note.");
  return text;
}
