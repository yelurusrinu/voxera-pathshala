import { optionalBookId } from "@/lib/server/learnRules";
import { createNote, listNotes } from "@/lib/server/notes";
import { jsonBody, respond } from "@/lib/server/route";

export const GET = (request: Request) =>
  respond(request, async (user) => ({ notes: await listNotes(user, optionalBookId(new URL(request.url).searchParams)) }));

export const POST = (request: Request) =>
  respond(request, async (user) => ({ note: await createNote(user, await jsonBody(request, 16 * 1024)) }), { write: true, status: 201 });
