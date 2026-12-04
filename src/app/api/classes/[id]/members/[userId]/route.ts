import { leaveClass, removeStudent } from "@/lib/server/classes";
import { respond } from "@/lib/server/route";

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string; userId: string }> }) {
  const { id, userId } = await ctx.params;
  return respond(request, async (user) => (userId === "me" ? leaveClass(user, id) : removeStudent(user, id, userId)), { write: true });
}
