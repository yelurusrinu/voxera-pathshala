import { geminiKey, voiceEngine } from "@/lib/realtime/keys";
import { requireUser } from "@/lib/server/session";

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  return Response.json({ engine: voiceEngine(), available: geminiKey() ? ["gemini", "local"] : ["local"] });
}
