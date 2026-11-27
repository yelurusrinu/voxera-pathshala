import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { HEADING_LINES, linesFor, pageOfChunk, paginate } from "./paginate";
import { chunkParagraphs, MAX_CHUNK_CHARS, parseBook, stripGutenbergBoilerplate } from "./parse";
import { buildIndex, search, tokenize } from "./search";
import { NARRATION_BLOCK, readPassage, searchBook, type ReadingState } from "./tools";

const raw = readFileSync(path.join(process.cwd(), "src/lib/book/fixtures/alice.txt"), "utf8");
const book = parseBook(raw, { id: "alice", title: "Alice", author: "Carroll", source: "test", language: "English" });
const index = buildIndex(book.chunks);
const deps = { book, index };

const state = (over: Partial<ReadingState> = {}): ReadingState => ({
  position: 0,
  lastBlockSize: 0,
  furthestRead: -1,
  spoilerGuard: true,
  resumeOffset: null,
  ...over,
});

describe("parsing", () => {
  it("removes the Gutenberg licence wrapper", () => {
    const body = stripGutenbergBoilerplate(raw);
    expect(body).not.toMatch(/PROJECT GUTENBERG EBOOK/);
  });

  it("finds all twelve chapters with titles, in order", () => {
    expect(book.chapters).toHaveLength(12);
    expect(book.chapters[0].title).toBe("CHAPTER I: Down the Rabbit-Hole");
    expect(book.chapters[6].title).toBe("CHAPTER VII: A Mad Tea-Party");
  });

  it("gives chunks contiguous indexes that tile each chapter", () => {
    book.chunks.forEach((c, i) => expect(c.index).toBe(i));
    book.chapters.forEach((ch, i) => {
      const next = book.chapters[i + 1];
      if (next) expect(next.firstChunk).toBe(ch.lastChunk + 1);
      expect(book.chunks[ch.firstChunk].chapterIndex).toBe(ch.index);
    });
    expect(book.chapters.at(-1)!.lastChunk).toBe(book.chunks.length - 1);
  });

  it("starts the text at the first sentence and keeps no table of contents", () => {
    expect(book.chunks[0].text.startsWith("Alice was beginning to get very tired")).toBe(true);
  });

  it("never merges paragraphs past the size limit", () => {
    const pieces = chunkParagraphs(["a".repeat(500), "b".repeat(500), "c".repeat(100)]);
    expect(pieces.map((p) => p.paragraphStart)).toEqual([0, 1]);
    for (const c of book.chunks) {
      if (c.text.includes("\n\n")) expect(c.text.replace(/\n\n/g, "").length).toBeLessThanOrEqual(MAX_CHUNK_CHARS);
    }
  });
});

describe("search", () => {
  it("drops stopwords and possessives", () => {
    expect(tokenize("Who is the Hatter's friend?")).toEqual(["hatter", "friend"]);
  });

  it("keeps words in non-Latin scripts whole", () => {
    expect(tokenize("ఆలిస్ కుందేలు, खरगोश!")).toEqual(["ఆలిస్", "కుందేలు", "खरगोश"]);
  });

  it("finds the tea party in chapter seven", () => {
    const hits = search(index, "twinkle twinkle little bat");
    expect(hits[0].chapterTitle).toContain("Mad Tea-Party");
  });

  it("returns nothing for words the book does not contain", () => {
    expect(search(index, "smartphone blockchain")).toEqual([]);
  });

  it("respects the reading boundary", () => {
    const boundary = book.chapters[1].lastChunk;
    const hits = search(index, "Queen of Hearts croquet", { maxChunkIndex: boundary, limit: 10 });
    for (const h of hits) expect(h.chunkIndex).toBeLessThanOrEqual(boundary);
  });
});

describe("search_book tool", () => {
  it("returns no passages when the guard is on and nothing has been read", () => {
    const out = searchBook(deps, { query: "Cheshire Cat", scope: "whole_book" }, state());
    expect(out.passages).toEqual([]);
  });

  it("lets the guard override a whole_book request", () => {
    const furthestRead = book.chapters[0].lastChunk;
    const out = searchBook(deps, { query: "Cheshire Cat grin", scope: "whole_book" }, state({ furthestRead }));
    for (const p of out.passages) expect(p.chunkIndex).toBeLessThanOrEqual(furthestRead);
    expect(out.result.scope).toBe("read_so_far");
  });

  it("searches the whole book when the guard is off", () => {
    const out = searchBook(deps, { query: "Cheshire Cat grin", scope: "whole_book" }, state({ spoilerGuard: false }));
    expect(out.passages.length).toBeGreaterThan(0);
    expect(out.passages[0].chapterIndex).toBeGreaterThan(0);
  });
});

describe("read_passage tool", () => {
  it("starts a new book at the first passage and records progress", () => {
    const out = readPassage(deps, { from: "next" }, state());
    expect(out.passages[0].chunkIndex).toBe(0);
    expect(out.start).toBe(0);
    expect(out.patch).toEqual({ position: 0, lastBlockSize: NARRATION_BLOCK, furthestRead: 0, resumeOffset: null });
  });

  it("continues after the passage just read, for next and for resume", () => {
    const s = state({ position: 4, lastBlockSize: 1, furthestRead: 4 });
    expect(readPassage(deps, { from: "next" }, s).passages[0].chunkIndex).toBe(5);
    expect(readPassage(deps, { from: "resume" }, s).passages[0].chunkIndex).toBe(5);
  });

  it("never goes back to the start of the book when continuing", () => {
    let s = state();
    for (let i = 0; i < 6; i++) {
      const out = readPassage(deps, { from: "next" }, s);
      expect(out.passages[0].chunkIndex).toBe(i);
      s = { ...s, ...out.patch };
    }
  });

  it("picks up mid-passage after an interruption", () => {
    const chunk = book.chunks[7].text;
    const cut = chunk.indexOf(". ") + 2;
    const out = readPassage(deps, { from: "next" }, state({ position: 7, lastBlockSize: 1, furthestRead: 7, resumeOffset: cut }));
    expect(out.passages[0].chunkIndex).toBe(7);
    expect(out.start).toBe(cut);
    expect(out.result.text).toBe(chunk.slice(cut));
    expect(out.result.continues_after_interruption).toBe(true);
    expect(out.patch?.resumeOffset).toBeNull();
  });

  it("moves on when the interruption was at the very end of a passage", () => {
    const len = book.chunks[7].text.length;
    const out = readPassage(deps, { from: "next" }, state({ position: 7, lastBlockSize: 1, furthestRead: 7, resumeOffset: len }));
    expect(out.passages[0].chunkIndex).toBe(8);
  });

  it("starts exactly at a passage chosen on the page", () => {
    const s = state({ position: 15, lastBlockSize: 0, furthestRead: 14 });
    expect(readPassage(deps, { from: "next" }, s).passages[0].chunkIndex).toBe(15);
  });

  it("repeats the last passage from its beginning only when asked", () => {
    const out = readPassage(deps, { from: "repeat" }, state({ position: 4, lastBlockSize: 1, furthestRead: 4, resumeOffset: 30 }));
    expect(out.passages[0].chunkIndex).toBe(4);
    expect(out.start).toBe(0);
  });

  it("jumps to a chapter start and rejects a missing chapter", () => {
    const out = readPassage(deps, { from: "chapter_start", chapter: 3 }, state());
    expect(out.passages[0].chunkIndex).toBe(book.chapters[2].firstChunk);
    expect(readPassage(deps, { from: "chapter_start", chapter: 40 }, state()).result.error).toBeDefined();
  });

  it("starts from a chosen passage number and clamps past the end", () => {
    const out = readPassage(deps, { from: "passage", passage: 11 }, state());
    expect(out.passages[0].chunkIndex).toBe(10);
    expect(readPassage(deps, { from: "passage", passage: 99999 }, state()).result.end_of_book).toBe(true);
  });

  it("reports the end of the book", () => {
    const last = book.chunks.length - 1;
    const out = readPassage(deps, { from: "next" }, state({ position: last, lastBlockSize: 1, furthestRead: last }));
    expect(out.result.end_of_book).toBe(true);
    expect(out.passages).toEqual([]);
  });
});

describe("catalog", () => {
  const expected: Record<string, { chapters: number; first: string; opens: string }> = {
    "photosynthesis": { chapters: 5, first: "Lesson 1 — How do plants get their food?", opens: "Every living thing needs food." },
    "percentages-interest": { chapters: 6, first: "Lesson 1 — What is a percentage?", opens: "\"Per cent\" means \"out of a hundred\"." },
    "motion-newton": { chapters: 5, first: "Lesson 1 — Distance, time and speed", opens: "When a bus moves from one stop to the next" },
    "light": { chapters: 5, first: "Lesson 1 — Light travels in straight lines", opens: "We see objects when light from them enters our eyes." },
    "acids-bases-salts": { chapters: 5, first: "Lesson 1 — Sour and bitter: acids and bases around us", opens: "Lemon, curd, tamarind and raw mango taste sour." },
    "digestion": { chapters: 5, first: "Lesson 1 — Why we digest food", opens: "The food we eat, like rice, dal, chapati and vegetables" },
    "nutrition": { chapters: 5, first: "Lesson 1 — What is in our food?", opens: "The food we eat contains substances our body needs" },
    "freedom-struggle": { chapters: 5, first: "Lesson 1 — The revolt of 1857", opens: "The English East India Company came to India to trade" },
    "monsoon": { chapters: 5, first: "Lesson 1 — What is a monsoon?", opens: "The word monsoon comes from the Arabic word mausim" },
    "electricity-basics": { chapters: 5, first: "Lesson 1 — What is electric current?", opens: "Everything around us is made of tiny particles" },
    "constitution-for-students": { chapters: 11, first: "Preamble", opens: "WE, THE PEOPLE OF INDIA" },
  };

  it.each(CATALOG.filter((e) => e.language === "English").map((e) => [e.id, e] as const))("parses %s into its chapters", (id, entry) => {
    const text = readFileSync(path.join(process.cwd(), "data", entry.file), "utf8");
    const parsed = parseBook(
      text,
      { id, title: entry.title, author: entry.author, source: "test", language: entry.language },
      entry,
    );
    expect(parsed.chapters).toHaveLength(expected[id].chapters);
    expect(parsed.chapters[0].title).toBe(expected[id].first);
    expect(parsed.chunks[0].text.startsWith(expected[id].opens)).toBe(true);
    expect(parsed.chunks.map((c) => c.text).join(" ")).not.toMatch(/PROJECT GUTENBERG/);
  });
});

describe("pagination", () => {
  const layout = { charsPerLine: 60, lines: 22 };
  const pages = paginate(book, layout);

  it("keeps every word of every passage, in order", () => {
    const rebuilt = new Map<number, string[]>();
    for (const page of pages) {
      for (const item of page.items) {
        const parts = rebuilt.get(item.chunk) ?? [];
        if (item.continued) parts[parts.length - 1] += ` ${item.text}`;
        else parts.push(item.text);
        rebuilt.set(item.chunk, parts);
      }
    }
    for (const chunk of book.chunks) expect(rebuilt.get(chunk.index)?.join("\n\n")).toBe(chunk.text);
    pages.forEach((p, i) => expect(p.number).toBe(i + 1));
  });

  it("starts each chapter on a new page", () => {
    expect(pages.filter((p) => p.startsChapter)).toHaveLength(book.chapters.length);
    for (const p of pages) {
      for (const item of p.items) expect(book.chunks[item.chunk].chapterIndex).toBe(p.chapterIndex);
    }
  });

  it("never fills a page past its line budget, and fills most pages well", () => {
    let wellFilled = 0;
    for (const p of pages) {
      const used =
        p.items.reduce((sum, item) => sum + linesFor(item.text, layout.charsPerLine), 0) +
        (p.startsChapter ? HEADING_LINES : 0);
      expect(used).toBeLessThanOrEqual(layout.lines);
      if (used >= layout.lines * 0.75) wellFilled++;
    }
    expect(wellFilled / pages.length).toBeGreaterThan(0.8);
  });

  it("re-flows for a smaller page without losing the passage", () => {
    const small = paginate(book, { charsPerLine: 34, lines: 16 });
    expect(small.length).toBeGreaterThan(pages.length);
    const last = book.chunks.length - 1;
    expect(pageOfChunk(pages, 0)).toBe(0);
    expect(small[pageOfChunk(small, last)].items.some((item) => item.chunk === last)).toBe(true);
  });
});
