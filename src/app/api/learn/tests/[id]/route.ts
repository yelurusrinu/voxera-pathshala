import { getTest, updateTest } from "@/lib/server/learn";
import { jsonBody, respond } from "@/lib/server/route";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ test: await getTest(user, id) }));
}

export async function PATCH(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ test: await updateTest(user, id, await jsonBody(request, 128 * 1024)) }), { write: true });
}
