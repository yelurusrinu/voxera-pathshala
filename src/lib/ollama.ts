import { generate, textOf } from "@/lib/gemini";
import { GEMINI_TEXT_MODEL, LOCAL_LLM, LOCAL_LLM_CTX, OLLAMA_URL } from "@/lib/realtime/config";
import { geminiKey } from "@/lib/realtime/keys";

export async function complete(prompt: string): Promise<string> {
  if (geminiKey() && process.env.VOXERA_ENGINE !== "local") {
    const out = textOf(await generate(GEMINI_TEXT_MODEL, { contents: [{ role: "user", parts: [{ text: prompt }] }] }));
    if (!out) throw new Error("Gemini returned no text.");
    return out;
  }
  return localComplete(prompt);
}

export async function localReachable(ms = 2000): Promise<boolean> {
  try {
    return (await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(ms) })).ok;
  } catch {
    return false;
  }
}

export async function localComplete(prompt: string, signal?: AbortSignal): Promise<string> {
  const res = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: LOCAL_LLM,
      prompt,
      stream: false,
      think: false,
      keep_alive: "30m",
      options: { num_ctx: LOCAL_LLM_CTX },
    }),
    signal,
  });
  const data = (await res.json().catch(() => null)) as { response?: string; error?: string } | null;
  if (!res.ok || !data) throw new Error(data?.error || `Ollama returned ${res.status}.`);
  const out = (data.response ?? "").trim();
  if (!out) throw new Error("The local model returned no text.");
  return out;
}

// gemma4:e2b on Ollama answered format: "json" with "structured output is unavailable", so JSON is cut out of plain text.
export function jsonIn(text: string): unknown {
  const start = text.search(/[[{]/);
  if (start < 0) return null;
  const close = text[start] === "[" ? "]" : "}";
  try {
    return JSON.parse(text.slice(start, text.lastIndexOf(close) + 1));
  } catch {
    return null;
  }
}
