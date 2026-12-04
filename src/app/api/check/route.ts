import { loadBook } from "@/lib/book/store";
import { complete } from "@/lib/ollama";
import { readJson } from "@/lib/server/body";
import { crossOrigin, requireUser, sameOrigin } from "@/lib/server/session";
import { refund, spend } from "@/lib/server/usage";
import { answerPrompt, checkPrompt, ideaOf, parseResult } from "@/lib/study";

const MAX_LESSON_CHARS = 5000;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return crossOrigin();
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const raw = await readJson(request, 64 * 1024);
  if (raw instanceof Response) return raw;
  const body = raw as Record<string, unknown> | null;
  const answer = typeof body?.answer === "string" ? body.answer.trim().slice(0, 1000) : "";
  const learner = typeof body?.learner === "string" ? body.learner.slice(0, 60) : null;
  const question = typeof body?.question === "string" ? body.question.trim().slice(0, 600) : "";
  const expected = typeof body?.expected === "string" ? body.expected.trim().slice(0, 400) : undefined;
  if (typeof body?.bookId !== "string" || !Number.isInteger(body?.chapter) || !answer) {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  const loading = loadBook(body.bookId, user.id);
  if (!loading) return Response.json({ error: "No such book." }, { status: 404 });
  const { book } = await loading;
  const chapter = book.chapters[body.chapter as number];
  if (!chapter) return Response.json({ error: "No such chapter." }, { status: 400 });

  const lesson = book.chunks
    .slice(chapter.firstChunk, chapter.lastChunk + 1)
    .map((c) => c.text)
    .join("\n\n")
    .slice(0, MAX_LESSON_CHARS);
  const idea = ideaOf(chapter);
  const limited = await spend(user.id, "tool");
  if (limited) return limited;
  try {
    const prompt = question ? answerPrompt(question, expected, lesson, answer, learner) : checkPrompt(idea, lesson, answer, learner);
    const result = parseResult(await complete(prompt));
    if (!result) {
      await refund(user.id, "tool");
      return Response.json({ error: "The answer could not be judged." }, { status: 502 });
    }
    return Response.json({ idea, result });
  } catch (err) {
    console.error("check failed", err instanceof Error ? err.message : "");
    await refund(user.id, "tool");
    return Response.json({ error: "The local model could not judge the answer." }, { status: 502 });
  }
}
