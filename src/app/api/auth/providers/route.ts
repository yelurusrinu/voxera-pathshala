import { connection } from "next/server";
import { googleEnabled } from "@/lib/server/auth";

export async function GET() {
  await connection();
  return Response.json({ google: googleEnabled }, { headers: { "Cache-Control": "no-store" } });
}
