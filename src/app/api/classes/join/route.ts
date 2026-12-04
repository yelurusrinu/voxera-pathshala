import { joinClass } from "@/lib/server/classes";
import { clientIp } from "@/lib/server/joinGuard";
import { jsonBody, respond } from "@/lib/server/route";

export const POST = (request: Request) =>
  respond(request, async (user) => ({ class: await joinClass(user, await jsonBody(request, 1024), clientIp(request.headers, process.env.TRUST_PROXY === "true")) }), { write: true });
