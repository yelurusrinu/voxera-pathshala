import { loadBook } from "@/lib/book/store";
import { readPassage, searchBook, type ReadFrom, type ReadingState } from "@/lib/book/tools";
import { readJson } from "@/lib/server/body";
import { isServerTool } from "@/lib/realtime/tools";
import { crossOrigin, requireUser, sameOrigin } from "@/lib/server/session";
import { spend } from "@/lib/server/usage";

function parseState(raw: unknown): ReadingState | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const ints = [s.position, s.lastBlockSize, s.furthestRead];
  if (!ints.every((n) => Number.isInteger(n)) || typeof s.spoilerGuard !== "boolean") return null;
  return {
    position: Math.max(0, s.position as number),
    lastBlockSize: Math.max(0, s.lastBlockSize as number),
    furthestRead: Math.max(-1, s.furthestRead as number),
    spoilerGuard: s.spoilerGuard,
    resumeOffset: Number.isInteger(s.resumeOffset) ? Math.max(0, s.resumeOffset as number) : null,
  };
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return crossOrigin();
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const raw = await readJson(request, 64 * 1024);
  if (raw instanceof Response) return raw;
  const body = raw as
    | { bookId?: unknown; name?: unknown; args?: unknown; state?: unknown }
    | null;
  const state = parseState(body?.state);
  const name = body?.name;
  const args = (body?.args ?? {}) as Record<string, unknown>;

  if (typeof name !== "string" || !isServerTool(name) || !state || typeof body?.bookId !== "string") {
    return Response.json({ error: "Invalid tool request." }, { status: 400 });
  }

  const loading = loadBook(body.bookId, user.id);
  if (!loading) return Response.json({ error: "No such book." }, { status: 404 });
  const limited = await spend(user.id, "tool");
  if (limited) return limited;

  let deps;
  try {
    deps = await loading;
  } catch {
    return Response.json({ error: "The book could not be loaded." }, { status: 500 });
  }

  if (name === "search_book") {
    const query = typeof args.query === "string" ? args.query.slice(0, 300) : "";
    if (!query.trim()) return Response.json({ error: "search_book needs a query." }, { status: 400 });
    const scope = args.scope === "whole_book" ? "whole_book" : "read_so_far";
    const chapter = Number.isInteger(args.chapter) ? (args.chapter as number) : undefined;
    return Response.json(searchBook(deps, { query, scope, chapter }, state));
  }

  const from: ReadFrom = (["next", "resume", "repeat", "chapter_start", "passage"] as const).includes(
    args.from as ReadFrom,
  )
    ? (args.from as ReadFrom)
    : "next";
  const chapter = Number.isInteger(args.chapter) ? (args.chapter as number) : undefined;
  const passage = Number.isInteger(args.passage) ? (args.passage as number) : undefined;
  return Response.json(readPassage(deps, { from, chapter, passage }, state));
}
