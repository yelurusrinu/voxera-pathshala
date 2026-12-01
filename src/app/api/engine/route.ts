import { geminiKey, voiceEngine } from "@/lib/realtime/keys";

export function GET() {
  return Response.json({ engine: voiceEngine(), available: geminiKey() ? ["gemini", "local"] : ["local"] });
}
