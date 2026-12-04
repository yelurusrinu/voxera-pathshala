import { notesForLesson } from "@/lib/server/classes";
import { respond } from "@/lib/server/route";

export const GET = (request: Request) =>
  respond(request, (user) => {
    const params = new URL(request.url).searchParams;
    return notesForLesson(user, params.get("book"), params.get("lesson"));
  });
