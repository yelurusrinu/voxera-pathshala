import { answerDoubt } from "@/lib/server/learn";
import { jsonBody, respond } from "@/lib/server/route";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ doubt: await answerDoubt(user, id, await jsonBody(request, 32 * 1024)) }), { write: true });
}
