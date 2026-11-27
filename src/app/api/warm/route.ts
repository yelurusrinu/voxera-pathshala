import { LOCAL_LLM, LOCAL_LLM_CTX, OLLAMA_URL } from "@/lib/realtime/config";

export async function POST() {
  try {
    await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: LOCAL_LLM, prompt: "", keep_alive: "30m", options: { num_ctx: LOCAL_LLM_CTX } }),
    });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 502 });
  }
}
