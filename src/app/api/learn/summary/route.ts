import { learnSummary } from "@/lib/server/learn";
import { optionalBookId } from "@/lib/server/learnRules";
import { respond } from "@/lib/server/route";

export const GET = (request: Request) => respond(request, (user) => learnSummary(user, optionalBookId(new URL(request.url).searchParams)));
