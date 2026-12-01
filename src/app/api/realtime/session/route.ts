import { GEMINI_LIVE_MODEL, GEMINI_LIVE_VOICE, GEMINI_TOKEN_URL, LOCAL_LLM, LOCAL_VOICE_URL, MAX_INSTRUCTIONS_CHARS } from "@/lib/realtime/config";
import { geminiKey, voiceEngine } from "@/lib/realtime/keys";
import type { SessionGrant } from "@/lib/voice/types";

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

function fail(code: string, error: string, status: number) {
  return Response.json({ code, error }, { status });
}

async function mintGemini(apiKey: string): Promise<Response> {
  const now = Date.now();
  let upstream: Response;
  try {
    upstream = await fetch(GEMINI_TOKEN_URL, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
      }),
    });
  } catch {
    return fail("network", "Could not reach Gemini.", 502);
  }
  const data = (await upstream.json().catch(() => null)) as { name?: string; error?: { message?: string } } | null;
  if (!upstream.ok || !data?.name) {
    console.error("gemini token mint failed", upstream.status, data?.error?.message);
    return fail("upstream", data?.error?.message || `Gemini rejected the session request (${upstream.status}).`, 502);
  }
  const grant: SessionGrant = { provider: "gemini", token: data.name, model: GEMINI_LIVE_MODEL, voice: GEMINI_LIVE_VOICE };
  return Response.json(grant);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("forbidden", "Cross-origin requests are not allowed.", 403);

  const body = (await request.json().catch(() => null)) as { instructions?: unknown; provider?: unknown } | null;
  const instructions = typeof body?.instructions === "string" ? body.instructions : "";
  if (!instructions || instructions.length > MAX_INSTRUCTIONS_CHARS) {
    return fail("bad_request", "Invalid session instructions.", 400);
  }

  const wanted = body?.provider === "local" || body?.provider === "gemini" ? body.provider : voiceEngine();
  if (wanted === "gemini" && geminiKey()) return mintGemini(geminiKey()!);
  const grant: SessionGrant = { provider: "local", token: LOCAL_VOICE_URL, model: LOCAL_LLM, voice: "indic-parler-tts" };
  return Response.json(grant);
}
