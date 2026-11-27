import { LOCAL_LLM, LOCAL_VOICE_URL, MAX_INSTRUCTIONS_CHARS } from "@/lib/realtime/config";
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

export async function POST(request: Request) {
  if (!sameOrigin(request)) return fail("forbidden", "Cross-origin requests are not allowed.", 403);

  const body = (await request.json().catch(() => null)) as { instructions?: unknown } | null;
  const instructions = typeof body?.instructions === "string" ? body.instructions : "";
  if (!instructions || instructions.length > MAX_INSTRUCTIONS_CHARS) {
    return fail("bad_request", "Invalid session instructions.", 400);
  }

  const grant: SessionGrant = { provider: "local", token: LOCAL_VOICE_URL, model: LOCAL_LLM, voice: "indic-parler-tts" };
  return Response.json(grant);
}
