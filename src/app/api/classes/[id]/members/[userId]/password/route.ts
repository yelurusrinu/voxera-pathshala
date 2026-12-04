import { resetStudentPassword } from "@/lib/server/classes";
import { respond } from "@/lib/server/route";

export async function POST(request: Request, ctx: { params: Promise<{ id: string; userId: string }> }) {
  const { id, userId } = await ctx.params;
  return respond(request, (user) => resetStudentPassword(user, id, userId), { write: true });
}
