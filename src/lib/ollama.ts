import { LOCAL_LLM, LOCAL_LLM_CTX, OLLAMA_URL } from "@/lib/realtime/config";

export async function complete(prompt: string): Promise<string> {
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
