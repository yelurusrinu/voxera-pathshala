import { addDoubt } from "@/lib/server/learn";
import { jsonBody, respond } from "@/lib/server/route";

export const POST = (request: Request) => respond(request, async (user) => ({ doubt: await addDoubt(user, await jsonBody(request, 32 * 1024)) }), { write: true, status: 201 });
