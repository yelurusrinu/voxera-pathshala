import { createAssignment, deleteAssignment, updateAssignment } from "@/lib/server/classes";
import { jsonBody, respond } from "@/lib/server/route";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ assignment: await createAssignment(user, id, await jsonBody(request)) }), { write: true, status: 201 });
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ assignment: await updateAssignment(user, id, await jsonBody(request)) }), { write: true });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => deleteAssignment(user, id, new URL(request.url).searchParams.get("id")), { write: true });
}
