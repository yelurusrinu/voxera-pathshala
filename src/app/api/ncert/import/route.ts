import { findNcertBook } from "@/lib/ncert/catalog";
import { importNcert, type ImportEvent } from "@/lib/ncert/import";
import { readJson } from "@/lib/server/body";
import { validImportToken } from "@/lib/server/importToken";
import { crossOrigin, requireUser, sameOrigin } from "@/lib/server/session";
import { spend } from "@/lib/server/usage";

export async function POST(request: Request) {
  const byScript = validImportToken(request.headers.get("x-import-token"));
  let userId: string | null = null;
  if (!byScript) {
    if (!sameOrigin(request)) return crossOrigin();
    const user = await requireUser(request);
    if (user instanceof Response) return user;
    userId = user.id;
  }
  const raw = await readJson(request, 4 * 1024);
  if (raw instanceof Response) return raw;
  const body = raw as { code?: unknown } | null;
  const book = findNcertBook(body?.code);
  if (!book) return Response.json({ error: "No such NCERT book." }, { status: 404 });
  if (userId) {
    const limited = await spend(userId, "import");
    if (limited) return limited;
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: ImportEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {}
      };
      try {
        await importNcert(book, emit, request.signal);
      } catch (err) {
        console.error("ncert import failed", book.code, err instanceof Error ? err.message : err);
        emit({ type: "error", message: "The book could not be imported." });
      }
      try {
        controller.close();
      } catch {}
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
