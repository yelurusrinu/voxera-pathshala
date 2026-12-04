import { createAnnouncement, deleteAnnouncement, listAnnouncements } from "@/lib/server/classes";
import { jsonBody, respond } from "@/lib/server/route";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ announcements: await listAnnouncements(user, id) }));
}

export async function POST(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => ({ announcement: await createAnnouncement(user, id, await jsonBody(request, 12 * 1024)) }), { write: true, status: 201 });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  return respond(request, async (user) => deleteAnnouncement(user, id, new URL(request.url).searchParams.get("id")), { write: true });
}
