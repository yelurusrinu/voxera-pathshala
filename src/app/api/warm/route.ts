import { LOCAL_LLM, LOCAL_LLM_CTX, OLLAMA_URL } from "@/lib/realtime/config";
import { geminiKey, voiceEngine } from "@/lib/realtime/keys";
import { readJson } from "@/lib/server/body";
import { requireUser } from "@/lib/server/session";

export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const raw = await readJson(req, 4 * 1024);
  if (raw instanceof Response) return raw;
  const body = (raw ?? {}) as { engine?: unknown };
  const engine = body.engine === "gemini" || body.engine === "local" ? body.engine : voiceEngine();
  if (engine === "gemini" && geminiKey()) return Response.json({ ok: true, engine: "gemini" });
  try {
    await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: LOCAL_LLM, prompt: "", keep_alive: "30m", options: { num_ctx: LOCAL_LLM_CTX } }),
      signal: AbortSignal.timeout(60_000),
    });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 502 });
  }
}
