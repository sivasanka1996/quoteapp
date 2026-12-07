export interface ReadItem {
  name: string;
  qty: number;
  rate: number | null;
  /** Matched Pricing catalog item id, set only when a `catalog` hint list was passed in. */
  catalogId?: string | null;
}

export interface ReadResult {
  items: ReadItem[];
  confidence: "full" | "partial" | "low";
  model?: string;
  passes?: number;
  notes?: string;
}

export const GEMINI_MODELS = [
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (default)" },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen" },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash (old)" },
] as const;

export type GeminiModelId = (typeof GEMINI_MODELS)[number]["id"];

/** A minimal catalog item, sent so Gemini can match extracted lines against it by meaning. */
export interface CatalogHint {
  id: string;
  name: string;
}

// Point VITE_IMAGE_PROXY_URL at your deployed Cloudflare Worker.
// Add to .env.local: VITE_IMAGE_PROXY_URL=https://your-worker.workers.dev
const PROXY_URL = import.meta.env.VITE_IMAGE_PROXY_URL as string | undefined;

export async function readImageItems(file: File, catalog?: CatalogHint[], model?: string): Promise<ReadResult> {
  if (!PROXY_URL) {
    throw new Error(
      "Image reader not configured — add VITE_IMAGE_PROXY_URL=https://... to .env.local"
    );
  }

  const imageBase64 = await fileToBase64(file);

  const response = await fetch(PROXY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64,
      mimeType: file.type || "image/jpeg",
      ...(catalog && catalog.length > 0 ? { catalog } : {}),
      ...(model ? { model } : {}),
    }),
  });

  if (!response.ok) {
    const msg = await response.text().catch(() => response.statusText);
    throw new Error(`Image reading failed: ${msg}`);
  }

  const result = await response.json();
  if (result.error) throw new Error(result.error);
  return result as ReadResult;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      resolve(dataUrl.split(",")[1]);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
