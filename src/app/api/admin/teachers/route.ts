import { blockTeacher, listTeachers } from "@/lib/server/adminTeachers";
import { jsonBody, respond } from "@/lib/server/route";

export const GET = (request: Request) => respond(request, async (user) => ({ teachers: await listTeachers(user) }));

export const POST = (request: Request) => respond(request, async (user) => ({ teacher: await blockTeacher(user, await jsonBody(request, 1024)) }), { write: true });
