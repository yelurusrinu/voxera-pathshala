import { classDetail, updateClass } from "@/lib/server/classes";
import { jsonBody, respond } from "@/lib/server/route";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, (user) => classDetail(user, id));
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ class: await updateClass(user, id, await jsonBody(request)) }), { write: true });
}
