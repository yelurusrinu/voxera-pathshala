import { markTeachDone } from "@/lib/server/learn";
import { jsonBody, respond } from "@/lib/server/route";

export const POST = (request: Request) => respond(request, async (user) => markTeachDone(user, await jsonBody(request, 4096)), { write: true });
