import { findNcertBook } from "@/lib/ncert/catalog";
import { coverFile, fetchNcert, imageType } from "@/lib/ncert/fetch";

export async function GET(_request: Request, ctx: RouteContext<"/api/ncert/cover/[code]">) {
  const { code } = await ctx.params;
  if (!findNcertBook(code)) return new Response("No such book.", { status: 404 });
  const result = await fetchNcert(coverFile(code)).catch(() => ({ kind: "refused" as const }));
  if (result.kind !== "ok") return new Response(null, { status: result.kind === "missing" ? 404 : 503 });
  return new Response(new Uint8Array(result.data), {
    headers: { "Content-Type": imageType(result.data), "Cache-Control": "public, max-age=604800, immutable" },
  });
}
