import { createClass, listClasses } from "@/lib/server/classes";
import { jsonBody, respond } from "@/lib/server/route";

export const GET = (request: Request) => respond(request, (user) => listClasses(user));

export const POST = (request: Request) =>
  respond(request, async (user) => ({ class: await createClass(user, await jsonBody(request)) }), { write: true, status: 201 });
