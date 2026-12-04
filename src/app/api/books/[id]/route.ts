import { loadBook } from "@/lib/book/store";
import { requireUser } from "@/lib/server/session";

export async function GET(request: Request, ctx: RouteContext<"/api/books/[id]">) {
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const { id } = await ctx.params;
  const loaded = loadBook(id, user.id);
  if (!loaded) return Response.json({ error: "No such book." }, { status: 404 });
  try {
    return Response.json((await loaded).book);
  } catch {
    return Response.json({ error: "The book file could not be loaded." }, { status: 500 });
  }
}
