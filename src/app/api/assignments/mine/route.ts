import { myAssignments } from "@/lib/server/classes";
import { respond } from "@/lib/server/route";

export const GET = (request: Request) => respond(request, (user) => myAssignments(user));
