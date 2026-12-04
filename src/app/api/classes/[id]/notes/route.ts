import { classNotes, createNote, deleteNote, updateNote } from "@/lib/server/classes";
import { LIMITS } from "@/lib/server/classRules";
import { jsonBody, respond } from "@/lib/server/route";

type Ctx = { params: Promise<{ id: string }> };
const MAX_BODY = LIMITS.noteChars * 4 + 2048;

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ notes: await classNotes(user, id) }));
}

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ note: await createNote(user, id, await jsonBody(request, MAX_BODY)) }), { write: true, status: 201 });
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ note: await updateNote(user, id, await jsonBody(request, MAX_BODY)) }), { write: true });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => deleteNote(user, id, new URL(request.url).searchParams.get("id")), { write: true });
}
