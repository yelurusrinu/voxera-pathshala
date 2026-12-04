import { saveProgress } from "@/lib/server/learn";
import { jsonBody, respond } from "@/lib/server/route";

export const PUT = (request: Request) => respond(request, async (user) => ({ progress: await saveProgress(user, await jsonBody(request, 4096)) }), { write: true });
