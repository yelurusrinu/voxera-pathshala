import { listTests, startTest } from "@/lib/server/learn";
import { parseTestQuery } from "@/lib/server/learnRules";
import { jsonBody, respond } from "@/lib/server/route";

export const GET = (request: Request) => respond(request, async (user) => ({ tests: await listTests(user, parseTestQuery(new URL(request.url).searchParams)) }));

export const POST = (request: Request) => respond(request, async (user) => startTest(user, await jsonBody(request, 256 * 1024)), { write: true, status: 201 });
