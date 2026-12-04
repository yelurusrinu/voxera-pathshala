import { findNcertBook } from "@/lib/ncert/catalog";
import { chapterFile, fetchNcert } from "@/lib/ncert/fetch";
import { requireUser } from "@/lib/server/session";

export async function GET(request: Request, ctx: RouteContext<"/api/ncert/pdf/[code]/[n]">) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const { code, n } = await ctx.params;
  const chapter = Number(n);
  if (!findNcertBook(code) || !Number.isInteger(chapter) || chapter < 1 || chapter > 30) {
    return new Response("No such chapter.", { status: 404 });
  }
  const result = await fetchNcert(chapterFile(code, chapter)).catch(() => ({ kind: "refused" as const }));
  if (result.kind !== "ok") return new Response(null, { status: result.kind === "missing" ? 404 : 503 });
  return new Response(new Uint8Array(result.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${chapterFile(code, chapter)}"`,
      "Cache-Control": "private, max-age=86400",
    },
  });
}
