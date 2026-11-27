import { connection } from "next/server";
import { listBooks } from "@/lib/book/store";

export async function GET() {
  await connection();
  return Response.json(await listBooks());
}
