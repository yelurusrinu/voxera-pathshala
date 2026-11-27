import { loadBook } from "@/lib/book/store";
import type { Book } from "@/lib/book/types";
import { complete, jsonIn } from "@/lib/ollama";

type Kind = "summary" | "characters" | "translate";

const MAX_SOURCE_CHARS = 24000;
const cache = new Map<string, unknown>();

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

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
  if (!sameOrigin(request)) return fail("Cross-origin requests are not allowed.", 403);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const kind = body?.kind;
  const language = typeof body?.language === "string" && body.language.trim() ? body.language.trim().slice(0, 40) : "English";
  if ((kind !== "summary" && kind !== "characters" && kind !== "translate") || typeof body?.bookId !== "string") {
    return fail("Invalid request.", 400);
  }

  const loading = loadBook(body.bookId);
  if (!loading) return fail("No such book.", 404);
  let book: Book;
  try {
    book = (await loading).book;
  } catch {
    return fail("The book could not be loaded.", 500);
  }

  let from: number;
  let to: number;
  let label: string;
  if (kind === "summary") {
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
  try {
    const text = await ask(prompt(kind, book, language, textOf(book, from, to), label));
    let result: unknown;
    if (kind === "characters") {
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
    return fail("Voxera could not prepare this right now. Try again in a moment.", 502);
  }
}
