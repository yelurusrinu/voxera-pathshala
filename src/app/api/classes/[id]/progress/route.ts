import { classProgress } from "@/lib/server/classes";
import { respond } from "@/lib/server/route";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return respond(request, (user) => classProgress(user, id));
}
