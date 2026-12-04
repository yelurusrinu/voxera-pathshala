import { loadBook } from "@/lib/book/store";
import { requireUser } from "@/lib/server/session";

export async function GET(request: Request, ctx: RouteContext<"/api/books/[id]">) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const { id } = await ctx.params;
  try {
    const loaded = await loadBook(id, user.id);
    if (!loaded) return Response.json({ error: "No such book." }, { status: 404 });
    return Response.json(loaded.book);
  } catch {
    return Response.json({ error: "The book file could not be loaded." }, { status: 500 });
  }
}
