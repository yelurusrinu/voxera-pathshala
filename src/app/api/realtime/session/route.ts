import { GEMINI_LIVE_MODEL, GEMINI_LIVE_VOICE, GEMINI_TOKEN_URL, LOCAL_LLM, LOCAL_VOICE_URL, MAX_INSTRUCTIONS_CHARS } from "@/lib/realtime/config";
import { geminiKey, voiceEngine } from "@/lib/realtime/keys";
import { readJson } from "@/lib/server/body";
import { crossOrigin, requireUser, sameOrigin } from "@/lib/server/session";
import { lastVoiceCharge, noteVoiceCharge, refund, spend } from "@/lib/server/usage";
import { resumeIsFree } from "@/lib/server/voiceResume";
import type { SessionGrant } from "@/lib/voice/types";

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
      signal: AbortSignal.timeout(15_000),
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
  if (!sameOrigin(request)) return crossOrigin();
  const user = await requireUser(request);
  if (user instanceof Response) return user;

  const raw = await readJson(request, 64 * 1024);
  if (raw instanceof Response) return raw;
  const body = raw as { instructions?: unknown; provider?: unknown; resume?: unknown } | null;
  const instructions = typeof body?.instructions === "string" ? body.instructions : "";
  if (!instructions || instructions.length > MAX_INSTRUCTIONS_CHARS) {
    return fail("bad_request", "Invalid session instructions.", 400);
  }

  const wanted = body?.provider === "local" || body?.provider === "gemini" ? body.provider : voiceEngine();
  const resume = body?.resume === true;
  const free = resumeIsFree(resume, resume ? await lastVoiceCharge(user.id) : null);
  if (!free) {
    const limited = await spend(user.id, "voice");
    if (limited) return limited;
  }
  if (wanted === "gemini" && geminiKey()) {
    const res = await mintGemini(geminiKey()!);
    if (!free) await (res.ok ? noteVoiceCharge(user.id) : refund(user.id, "voice"));
    return res;
  }
  if (!free) await noteVoiceCharge(user.id);
  const grant: SessionGrant = { provider: "local", token: LOCAL_VOICE_URL, model: LOCAL_LLM, voice: "indic-parler-tts" };
  return Response.json(grant);
}
