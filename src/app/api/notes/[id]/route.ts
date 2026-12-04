import { deleteNote, updateNote } from "@/lib/server/notes";
import { jsonBody, respond } from "@/lib/server/route";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ note: await updateNote(user, id, await jsonBody(request, 16 * 1024)) }), { write: true });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => deleteNote(user, id), { write: true });
}
