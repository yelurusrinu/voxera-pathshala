import type { NextRequest } from "next/server";
import { chapterFile, readCached } from "@/lib/ncert/fetch";
import { findNcertBook } from "@/lib/ncert/catalog";
import { requireUser } from "@/lib/server/session";
import { spend } from "@/lib/server/usage";
import { isBuilding, readPlan, startBuild, takeFailure } from "@/lib/teach/plan";

export async function GET(req: NextRequest, ctx: RouteContext<"/api/teach/[book]/[lesson]">) {
  const user = await requireUser(req);
  if (user instanceof Response) return user;
  const params = await ctx.params;
  const code = params.book.replace(/^ncert-/, "");
  const book = findNcertBook(code);
  const lesson = Number(params.lesson);
  if (!book || !Number.isInteger(lesson) || lesson < 1 || lesson > book.chapters) {
    return Response.json({ error: "This lesson was not found.", code: "missing" }, { status: 404 });
  }

  const plan = await readPlan(code, lesson);
  if (plan) return Response.json({ plan });
  if (req.nextUrl.searchParams.get("cached") === "1") return Response.json({ status: "none" });
  if (isBuilding(code, lesson)) return Response.json({ status: "preparing" });

  const failure = takeFailure(code, lesson);
  if (failure) return Response.json({ error: failure, code: "build" }, { status: 502 });

  if (!(await readCached(chapterFile(code, lesson)))) {
    return Response.json({ error: "This lesson's pages are not downloaded yet. Open the lesson in Book view first.", code: "missing" }, { status: 404 });
  }

  const limited = await spend(user.id, "teach");
  if (limited) return limited;

  void startBuild(code, lesson).catch(() => {});
  return Response.json({ status: "preparing" });
}
