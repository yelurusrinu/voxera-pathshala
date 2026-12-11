import { loadBook } from "@/lib/book/store";
import { generate, textOf } from "@/lib/gemini";
import { localComplete, localReachable } from "@/lib/ollama";
import { GEMINI_TEXT_MODEL } from "@/lib/realtime/config";
import { geminiKey } from "@/lib/realtime/keys";
import { readJson } from "@/lib/server/body";
import { crossOrigin, requireUser, sameOrigin } from "@/lib/server/session";
import { refund, spend } from "@/lib/server/usage";
import { explain, readExplainBody } from "@/lib/teach/explain";
import { activeTestItems, leaksAnswer, TEST_HINT_ANSWER } from "@/lib/teach/testGuard";
import { readPlan } from "@/lib/teach/plan";

async function lessonText(bookId: string, chapter: number, viewer: string): Promise<string> {
  const loaded = await loadBook(bookId, viewer);
  if (!loaded) return "";
  const { book } = loaded;
  const ch = book.chapters[book.ncert ? book.ncert.chapterFiles.indexOf(chapter) : chapter - 1];
  if (!ch) return "";
  return book.chunks
    .slice(ch.firstChunk, ch.lastChunk + 1)
    .map((c) => c.text)
    .join("\n\n")
    .slice(0, 5000);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return crossOrigin();
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  if (user.role !== "student") return Response.json({ error: "Only students can ask doubts here.", code: "forbidden" }, { status: 403 });
  const raw = await readJson(request, 16 * 1024);
  if (raw instanceof Response) return raw;
  const body = readExplainBody(raw);
  if (typeof body === "string") return Response.json({ error: body }, { status: 400 });
  const testItems = await activeTestItems(user.id, body.bookId, body.chapter).catch(() => null);
  const input = { ...body, mode: testItems ? ("test" as const) : ("lesson" as const) };

  const limited = await spend(user.id, "insight");
  if (limited) return limited;
  const lesson = await lessonText(input.bookId, input.chapter, user.id).catch(() => "");
  const plan = input.bookId.startsWith("ncert-") ? await readPlan(input.bookId.slice(6), input.chapter).catch(() => null) : null;
  const sources = (plan?.units ?? []).flatMap((u) => [u.equation ?? "", ...u.steps.map((st) => st.show)]).filter(Boolean);
  const result = await explain(input, {
    lesson,
    sources,
    grade: user.grade,
    models: [process.env.GEMINI_EXPLAIN_MODEL || process.env.GEMINI_TEACH_MODEL || "gemini-3.5-flash", process.env.GEMINI_FALLBACK_MODEL || GEMINI_TEXT_MODEL],
    gemini: geminiKey() ? async (model, request, signal) => textOf(await generate(model, request, 0, signal)) : undefined,
    local: localComplete,
    localReachable,
  });
  if (result.fallback) await refund(user.id, "insight");
  if (testItems && leaksAnswer(`${result.answer} ${JSON.stringify(result.board?.lines ?? [])}`, testItems)) {
    return Response.json({ answer: TEST_HINT_ANSWER });
  }
  return Response.json(result);
}
