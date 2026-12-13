import { loadBook } from "@/lib/book/store";
import type { Book } from "@/lib/book/types";
import { cleanNotes, cleanQuiz, fillNotes, notesLines, parseNumbered } from "@/lib/book/notes";
import { jsonIn } from "@/lib/jsonIn";
import { complete } from "@/lib/ollama";
import { readJson } from "@/lib/server/body";
import { crossOrigin, requireUser, sameOrigin } from "@/lib/server/session";
import { refund, spend } from "@/lib/server/usage";

type Kind = "summary" | "characters" | "translate" | "notes" | "notes-translate" | "test";

const KINDS: Kind[] = ["summary", "characters", "translate", "notes", "notes-translate", "test"];

function translatePrompt(lines: string[], language: string): string {
  return `Translate each numbered line of these school revision notes into ${language}, in its own script, in simple words a school student understands. Keep scientific terms students learn in English in brackets after the translation, such as "పత్రహరితం (chlorophyll)". Keep numbers as they are. Reply with every line, using the same numbers, one per line, such as "1. <translation of line 1>", and nothing else.\n\n${lines.map((l, i) => `${i + 1}. ${l}`).join("\n")}`;
}

const MAX_SOURCE_CHARS = 14000;
const cache = new Map<string, unknown>();

function fail(error: string, status: number) {
  return Response.json({ error }, { status });
}

function textOf(book: Book, from: number, to: number): string {
  const text = book.chunks
    .slice(from, to + 1)
    .map((c) => c.text)
    .join("\n\n");
  if (text.length <= MAX_SOURCE_CHARS) return text;
  const half = MAX_SOURCE_CHARS / 2;
  return `${text.slice(0, half)}\n\n[…]\n\n${text.slice(-half)}`;
}

function prompt(kind: Kind, book: Book, language: string, source: string, label: string): string {
  const tongue = `Write in ${language}, in its own script, in plain everyday words.`;
  if (kind === "notes") {
    return `You are a school teacher making revision notes for ${label} of the textbook "${book.title}". ${tongue} Use only the lesson text below. Reply with JSON only, in this shape:
{"points": ["4 to 6 key points, one clear sentence each"], "words": [{"term": "a key term", "meaning": "one short sentence"}], "map": {"label": "the lesson idea in a few words", "children": [{"label": "a branch in 2 to 4 words", "children": [{"label": "a detail in a few words"}]}]}, "quiz": [{"q": "a short question a teacher would ask aloud", "a": "its answer in one sentence", "options": ["four short choices, one of them correct"], "correct": 0}]}
Give 3 to 6 words, 3 to 5 map branches with up to 3 details each, and exactly 3 quiz questions answerable from the lesson. Each question has 4 options and "correct" is the index of the right one; vary its position.

${source}`;
  }
  if (kind === "summary" && book.kind === "textbook") {
    return `Write revision notes for ${label} of the textbook "${book.title}" for a student, to be read aloud: five to seven short sentences giving the key ideas in order, the important terms with what they mean, and one everyday example. ${tongue} Use only the text below. Output only the notes.\n\n${source}`;
  }
  if (kind === "summary") {
    return `Summarise ${label} of "${book.title}" by ${book.author} for a listener, in six to eight short sentences that can be read aloud: who appears, what happens in order, and how it ends. ${tongue} Use only the text below. Output only the summary.\n\n${source}`;
  }
  if (kind === "characters") {
    return `List the characters who appear in the text below, from "${book.title}" by ${book.author}, up to where it stops: at most twelve, most important first. For each give the name and one short sentence on who they are and what they have done so far. Mention nothing that happens after the text ends. ${tongue} Reply with JSON only: [{"name": "...", "who": "..."}].\n\n${source}`;
  }
  return `Translate this passage from "${book.title}" into natural, faithful ${language}, keeping every event, line of dialogue and name, sentence by sentence. ${tongue} Output only the translation.\n\n${source}`;
}

async function ask(text: string): Promise<string> {
  return complete(text);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return crossOrigin();
  const user = await requireUser(request);
  if (user instanceof Response) return user;
  const raw = await readJson(request, 256 * 1024);
  if (raw instanceof Response) return raw;
  const body = raw as Record<string, unknown> | null;
  const kind = body?.kind;
  const language = typeof body?.language === "string" && body.language.trim() ? body.language.trim().slice(0, 40) : "English";
  if (!KINDS.includes(kind as Kind) || typeof body?.bookId !== "string") {
    return fail("Invalid request.", 400);
  }

  const loaded = await loadBook(body.bookId, user.id).catch(() => undefined);
  if (loaded === null) return fail("No such book.", 404);
  if (!loaded) return fail("The book could not be loaded.", 500);
  const book: Book = loaded.book;

  let from: number;
  let to: number;
  let label: string;
  if (kind === "notes-translate") {
    const chapter = Number(body.chapter);
    const source = book.notes?.[chapter] ?? cleanNotes(body.notes);
    if (!book.chapters[chapter] || !source) return fail("No notes for this lesson.", 400);
    const key = `${book.id}:notes-translate:${chapter}:${language}`;
    if (cache.has(key)) return Response.json(cache.get(key));
    const limited = await spend(user.id, "insight");
    if (limited) return limited;
    try {
      const lines = notesLines(source);
      const reply = await ask(translatePrompt(lines, language));
      const translated = parseNumbered(reply, lines.length);
      if (translated.filter(Boolean).length < lines.length / 2) {
        await refund(user.id, "insight");
        return fail("The translation came back incomplete. Try again.", 502);
      }
      const notes = fillNotes(source, lines.map((l, i) => translated[i] || l));
      cache.set(key, { notes });
      return Response.json({ notes });
    } catch (err) {
      console.error("notes translation failed", err instanceof Error ? err.message : "");
      await refund(user.id, "insight");
      return fail("Voxera could not translate these notes right now. Try again in a moment.", 502);
    }
  }

  if (kind === "test") {
    const picked = (Array.isArray(body.chapters) ? body.chapters : []).map(Number).filter((n) => book.chapters[n]).slice(0, 20);
    if (!picked.length) return fail("No such chapter.", 400);
    const avoid = (Array.isArray(body.avoid) ? body.avoid : []).filter((q): q is string => typeof q === "string").slice(0, 40);
    const share = Math.floor(MAX_SOURCE_CHARS / picked.length);
    const source = picked
      .map((n) => {
        const c = book.chapters[n];
        const text = textOf(book, c.firstChunk, c.lastChunk);
        const start = text.length > share ? Math.floor(Math.random() * (text.length - share)) : 0;
        return `[Chapter ${n}: ${c.title}]\n${text.slice(start, start + share)}`;
      })
      .join("\n\n");
    const limited = await spend(user.id, "insight");
    if (limited) return limited;
    try {
      const reply = await ask(
        `You are a school teacher writing a fresh test from the textbook "${book.title}". Write in ${language}, in plain everyday words. Use only the text below. Write exactly 10 new multiple-choice questions spread across the chapters given, mixing facts, reasons and, where the text has maths or equations, short problems to work out. Do not repeat or reword any of these earlier questions: ${avoid.length ? avoid.map((q) => `"${q}"`).join("; ") : "none"}. Reply with JSON only: [{"chapter": <the chapter number in brackets>, "q": "question", "a": "the answer in one sentence, with the working for a problem", "options": ["four short choices"], "correct": <index of the right choice, varied>}]\n\n${source}`,
      );
      const quiz = cleanQuiz(jsonIn(reply), 10).filter((x) => x.options);
      if (quiz.length < 5) {
        await refund(user.id, "insight");
        return fail("The test came back incomplete. Try again.", 502);
      }
      return Response.json({ quiz });
    } catch (err) {
      console.error("test failed", err instanceof Error ? err.message : "");
      await refund(user.id, "insight");
      return fail("Voxera could not prepare this test right now. Try again in a moment.", 502);
    }
  }

  if (kind === "summary" || kind === "notes") {
    const chapter = book.chapters[Number(body.chapter)];
    if (!chapter) return fail("No such chapter.", 400);
    [from, to, label] = [chapter.firstChunk, chapter.lastChunk, `the chapter "${chapter.title}"`];
  } else if (kind === "characters") {
    const upto = Math.min(book.chunks.length - 1, Number.isInteger(body.upto) ? (body.upto as number) : -1);
    if (upto < 0) return Response.json({ characters: [] });
    [from, to, label] = [0, upto, "the book so far"];
  } else {
    const chunk = Number(body.chunk);
    if (!book.chunks[chunk]) return fail("No such passage.", 400);
    [from, to, label] = [chunk, chunk, "this passage"];
  }

  const key = `${book.id}:${kind}:${from}:${to}:${language}`;
  if (cache.has(key)) return Response.json(cache.get(key));
  const limited = await spend(user.id, "insight");
  if (limited) return limited;
  try {
    const text = await ask(prompt(kind as Kind, book, language, textOf(book, from, to), label));
    let result: unknown;
    if (kind === "notes") {
      const notes = cleanNotes(jsonIn(text));
      if (!notes) {
        await refund(user.id, "insight");
        return fail("Voxera could not prepare notes for this lesson. Try again.", 502);
      }
      result = { notes };
    } else if (kind === "characters") {
      const parsed = jsonIn(text);
      const list = (Array.isArray(parsed) ? parsed : Object.values((parsed ?? {}) as object).find(Array.isArray) ?? []) as { name?: unknown; who?: unknown }[];
      result = {
        characters: (Array.isArray(list) ? list : [])
          .filter((c) => typeof c.name === "string" && typeof c.who === "string")
          .slice(0, 12)
          .map((c) => ({ name: c.name, who: c.who })),
      };
    } else {
      result = { text };
    }
    cache.set(key, result);
    return Response.json(result);
  } catch (err) {
    console.error("insights failed", kind, err instanceof Error ? err.message : "");
    await refund(user.id, "insight");
    return fail("Voxera could not prepare this right now. Try again in a moment.", 502);
  }
}
