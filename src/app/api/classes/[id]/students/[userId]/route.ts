import { studentDetail } from "@/lib/server/classes";
import { respond } from "@/lib/server/route";

export async function GET(request: Request, ctx: { params: Promise<{ id: string; userId: string }> }) {
  const { id, userId } = await ctx.params;
  return respond(request, (user) => studentDetail(user, id, userId));
}
