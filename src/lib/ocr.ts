/**
 * On-device OCR via Tesseract.js, lazy-loaded from CDN on first use so the
 * bundle stays lean and offline/PWA shell keeps working without it.
 * The recognized text lands in the sticky's searchable `text in image:`
 * block through the existing MediaTextEditor save flow.
 */
type OcrWorkerLike = {
  recognize: (image: string) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<unknown>;
};

type TesseractLike = {
  createWorker: (lang: string) => Promise<OcrWorkerLike>;
};

declare global {
  interface Window {
    Tesseract?: TesseractLike;
  }
}

const CDN_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";

let loading: Promise<TesseractLike> | null = null;

function loadTesseract(): Promise<TesseractLike> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!loading) {
    loading = new Promise<TesseractLike>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = CDN_URL;
      script.async = true;
      script.addEventListener("load", () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error("OCR library did not initialize."));
      });
      script.addEventListener("error", () => reject(new Error("Could not load the OCR library — it needs an internet connection once.")));
      document.head.appendChild(script);
    });
  }
  return loading;
}

/** Reads the text out of an image URL (same-origin media URL works). */
export async function ocrImageText(imageUrl: string): Promise<string> {
  const tesseract = await loadTesseract();
  const worker = await tesseract.createWorker("eng");
  try {
    const { data } = await worker.recognize(imageUrl);
    return data.text.trim();
  } finally {
    try {
      await worker.terminate();
    } catch {
      /* worker already gone */
    }
  }
}
