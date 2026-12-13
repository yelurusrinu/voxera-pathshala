import { GEMINI_GENERATE_URL } from "@/lib/realtime/config";
import { geminiKey } from "@/lib/realtime/keys";
import { vertexProject, vertexToken, vertexUrl } from "@/lib/vertex";

export interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; inlineData?: { data: string; mimeType: string } }[] } }[];
}

const RETRIES = 3;

export const geminiTextReady = () => Boolean(vertexProject() || geminiKey());

export async function generate(model: string, body: unknown, retries = RETRIES, signal?: AbortSignal): Promise<GeminiResponse> {
  const vertex = Boolean(vertexProject());
  const key = geminiKey();
  if (!vertex && !key) throw new Error("GEMINI_API_KEY is not set.");
  for (let attempt = 0; ; attempt++) {
    const auth: Record<string, string> = vertex ? { Authorization: `Bearer ${await vertexToken()}` } : { "x-goog-api-key": key! };
    const res = await fetch(vertex ? vertexUrl(model) : GEMINI_GENERATE_URL(model), {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data) return data as GeminiResponse;
    // Hit for real: Gemini models answered 503 "experiencing high demand" and succeeded on a later try.
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
      continue;
    }
    throw new Error(data?.error?.message || `Gemini returned ${res.status}.`);
  }
}

export async function generateWithFallback(models: string[], body: unknown): Promise<GeminiResponse> {
  let failure: unknown;
  for (const [i, model] of models.entries()) {
    try {
      return await generate(model, body, i === models.length - 1 ? RETRIES : 0);
    } catch (err) {
      failure = err;
    }
  }
  throw failure;
}

export function textOf(data: GeminiResponse): string {
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
}
