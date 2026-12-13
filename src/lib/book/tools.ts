import { search, type SearchIndex } from "./search";
import { METER_LABEL } from "./sentences";
import type { Book, Chunk, Passage } from "./types";

export const NARRATION_BLOCK = 1;

export interface ReadingState {
  position: number;
  lastBlockSize: number;
  furthestRead: number;
  spoilerGuard: boolean;
  resumeOffset: number | null;
}

export interface ToolOutcome {
  result: Record<string, unknown>;
  passages: Passage[];
  start?: number;
  patch?: Partial<ReadingState>;
}

interface Deps {
  book: Book;
  index: SearchIndex;
}

export function nextStart(state: ReadingState): { chunk: number; offset: number } {
  if (state.resumeOffset !== null && state.lastBlockSize > 0) {
    return { chunk: state.position, offset: state.resumeOffset };
  }
  if (state.lastBlockSize === 0) return { chunk: state.position, offset: 0 };
  return { chunk: state.position + state.lastBlockSize, offset: 0 };
}

function toPassage(book: Book, i: number): Passage {
  const c = book.chunks[i];
  return {
    chunkIndex: c.index,
    chapterIndex: c.chapterIndex,
    chapterTitle: c.chapterTitle,
    text: c.text,
  };
}

// The word search splits "1.5" into "1" and "5", so "check equation 1.5" found nothing.
// NCERT prints "Q U E S T I O N S" letter-spaced, so "question 1" never matched it either.
const QUESTION_HEAD = /Q\s?U\s?E\s?S\s?T\s?I\s?O\s?N\s?S|E\s?X\s?E\s?R\s?C\s?I\s?S\s?E\s?S/;
const ASKS_QUESTIONS = /\b(?:(?:first|second|third|next|last|\d+(?:st|nd|rd|th)?)\s+(?:in-?text\s+)?(?:question|exercise)s?|(?:question|exercise)s?\s+(?:no\.?\s*)?\d+|in-?text questions)\b|(?:प्रश्न|सवाल|ప్రశ్న|ಪ್ರಶ್ನೆ)\s*\d/i;

function numberedPassages(book: Book, query: string, maxChunk?: number, chapter?: number): Passage[] {
  const label = query.match(/\b(\d{1,2}\.\d{1,2})\b/)?.[1];
  const inScope = (c: Book["chunks"][number]) => (maxChunk === undefined || c.index <= maxChunk) && (chapter === undefined || c.chapterIndex === chapter);
  if (label) {
    const mark = `(${label})`;
    return book.chunks.filter((c) => c.text.includes(mark) && inScope(c)).slice(0, 2).map((c) => toPassage(book, c.index));
  }
  if (!ASKS_QUESTIONS.test(query)) return [];
  return book.chunks.filter((c) => QUESTION_HEAD.test(c.text) && inScope(c)).slice(0, 3).map((c) => toPassage(book, c.index));
}

function forModel(p: Passage) {
  return { passage: p.chunkIndex + 1, chapter: p.chapterTitle, text: p.text };
}

export function searchBook(
  { book, index }: Deps,
  args: { query: string; scope: "read_so_far" | "whole_book"; chapter?: number; limit?: number },
  state: ReadingState,
): ToolOutcome {
  const bounded = state.spoilerGuard || args.scope === "read_so_far";
  if (bounded && state.furthestRead < 0) {
    return {
      result: {
        passages: [],
        note: "The listener has not read anything yet, so nothing is in scope. Say so in one sentence.",
        spoiler_guard: state.spoilerGuard,
      },
      passages: [],
    };
  }

  const found = search(index, args.query, {
    limit: typeof args.limit === "number" ? Math.max(1, Math.min(20, Math.floor(args.limit))) : 4,
    maxChunkIndex: bounded ? state.furthestRead : undefined,
    chapterIndex: args.chapter ? args.chapter - 1 : undefined,
  });
  const numbered = numberedPassages(book, args.query, bounded ? state.furthestRead : undefined, args.chapter ? args.chapter - 1 : undefined);
  const passages = [...numbered, ...found.filter((p) => !numbered.some((n) => n.chunkIndex === p.chunkIndex))].slice(0, Math.max(found.length, numbered.length));

  return {
    result: {
      book: book.title,
      scope: bounded ? "read_so_far" : "whole_book",
      spoiler_guard: state.spoilerGuard,
      passages: passages.map(forModel),
      note:
        passages.length === 0
          ? "No matching passage was found. Say so plainly; do not answer from memory as if the book said it."
          : "Base the answer on these passages and say which chapter they come from.",
    },
    passages,
  };
}

export const PRACTICE_NOTE =
  "This passage has the book's own questions, examples or exercises. Take them one by one: read the question aloud, then solve it step by step on the board (maths as math lines, chemistry as equations), give the final answer clearly, and only then go on to the next question and the rest of the lesson. Never skip them.";

export const VERSE_NOTE =
  "This passage contains verse. Read the story as normal prose. For each verse, say its prose meaning (verse_meanings gives it when present) naturally in the flow of the story; you may first recite the verse briefly only if it is short. Never stop to analyse a verse.";

export function isVerse(text: string): boolean {
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.some((l) => METER_LABEL.test(l.trim().split(" ")[0]))) return true;
  const broken = text.split("\n\n").filter((p) => p.includes("\n")).length;
  const avg = lines.reduce((n, l) => n + l.length, 0) / Math.max(1, lines.length);
  return broken > 0 && lines.length >= 4 && avg < 70;
}

function versesFrom(chunk: Chunk, offset: number) {
  return (chunk.verses ?? [])
    .filter((v) => v.end > offset)
    .map((v) => ({ verse: chunk.text.slice(Math.max(v.start, offset), v.end), meaning: v.meaning }));
}

export type ReadFrom = "next" | "resume" | "repeat" | "chapter_start" | "passage";

export function readPassage(
  { book }: Deps,
  args: { from: ReadFrom; chapter?: number; passage?: number },
  state: ReadingState,
): ToolOutcome {
  let chunk: number;
  let offset = 0;
  if (args.from === "chapter_start") {
    const chapter = book.chapters.find((c) => c.index === (args.chapter ?? 0) - 1);
    if (!chapter) {
      return {
        result: { error: `There is no chapter ${args.chapter}. The book has ${book.chapters.length} chapters.` },
        passages: [],
      };
    }
    chunk = chapter.firstChunk;
  } else if (args.from === "passage") {
    chunk = Math.max(0, (args.passage ?? 1) - 1);
  } else if (args.from === "repeat") {
    chunk = state.position;
  } else {
    ({ chunk, offset } = nextStart(state));
  }

  if (chunk < book.chunks.length && offset >= book.chunks[chunk].text.length - 1) {
    chunk += 1;
    offset = 0;
  }
  if (chunk >= book.chunks.length) {
    return { result: { end_of_book: true, note: "The book is finished." }, passages: [] };
  }

  const passage = toPassage(book, chunk);
  const startsChapter = offset === 0 && book.chapters.some((c) => c.firstChunk === chunk);
  const text = passage.text.slice(offset);
  const meanings = versesFrom(book.chunks[chunk], offset);
  const verse = meanings.length > 0 || isVerse(text);
  const practice = QUESTION_HEAD.test(text) || /\b(Example|Activity|Exercise)\s+\d/.test(text);
  const note =
    offset > 0
      ? "This picks up mid-passage where the listener interrupted. Continue naturally from here without re-introducing it, and do not repeat any explanation you already gave. Deliver it as the Language rules say, then follow the interaction style."
      : "Deliver this as the Language rules say, then follow the interaction style. To go on afterwards, call read_passage with from=next.";
  return {
    result: {
      passage: chunk + 1,
      of: book.chunks.length,
      chapter: passage.chapterTitle,
      starts_new_chapter: startsChapter,
      continues_after_interruption: offset > 0,
      text,
      end_of_book: chunk === book.chunks.length - 1,
      ...(verse ? { is_verse: true } : {}),
      ...(meanings.length ? { verse_meanings: meanings } : {}),
      note: [verse ? VERSE_NOTE : "", practice ? PRACTICE_NOTE : "", note].filter(Boolean).join(" "),
    },
    passages: [passage],
    start: offset,
    patch: {
      position: chunk,
      lastBlockSize: NARRATION_BLOCK,
      furthestRead: Math.max(state.furthestRead, chunk),
      resumeOffset: null,
    },
  };
}
