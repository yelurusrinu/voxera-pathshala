import { connection } from "next/server";
import { listBooks } from "@/lib/book/store";
import { requireUser } from "@/lib/server/session";

export async function GET(request: Request) {
  await connection();
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  return Response.json(await listBooks(user.id), { headers: { "Cache-Control": "private, no-store" } });
}
