import { loadBook } from "@/lib/book/store";

export async function GET(_request: Request, ctx: RouteContext<"/api/books/[id]">) {
  const { id } = await ctx.params;
  const loaded = loadBook(id);
  if (!loaded) return Response.json({ error: "No such book." }, { status: 404 });
  try {
    return Response.json((await loaded).book);
  } catch {
    return Response.json({ error: "The book file could not be loaded." }, { status: 500 });
  }
}
