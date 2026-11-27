import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pageOfOffset, paginate } from "./paginate";
import { parseBook } from "./parse";
import { sentenceSpans, sentenceStartAtOrBefore, spanAt } from "./sentences";

const texts = (text: string) => sentenceSpans(text).map((s) => text.slice(s.start, s.end));

const raw = readFileSync(path.join(process.cwd(), "src/lib/book/fixtures/alice.txt"), "utf8");
const book = parseBook(raw, { id: "alice", title: "Alice", author: "Carroll", source: "test", language: "English" });

describe("sentenceSpans", () => {
  it("splits plain sentences", () => {
    expect(texts("The cat sat. The dog ran. Then it rained.")).toEqual([
      "The cat sat.",
      "The dog ran.",
      "Then it rained.",
    ]);
  });

  it("splits on exclamation and question marks", () => {
    expect(texts("Who are you? I hardly know! Well then.")).toEqual(["Who are you?", "I hardly know!", "Well then."]);
  });

  it("keeps closing quotes with their sentence", () => {
    expect(texts("“Oh dear! Oh dear! I shall be late!” (when she thought it over afterwards)")).toEqual([
      "“Oh dear!",
      "Oh dear!",
      "I shall be late!”",
      "(when she thought it over afterwards)",
    ]);
  });

  it("does not split after common abbreviations", () => {
    expect(texts("Mr. Holmes met Mrs. Hudson and Dr. Watson. They talked.")).toEqual([
      "Mr. Holmes met Mrs. Hudson and Dr. Watson.",
      "They talked.",
    ]);
  });

  it("splits at paragraph breaks even without punctuation", () => {
    expect(texts("A heading\n\nThe first line")).toEqual(["A heading", "The first line"]);
  });

  it("never starts or ends a span on whitespace", () => {
    const text = "  \n Leading space.   Trailing too.  \n\n  Last one   ";
    const spans = sentenceSpans(text);
    expect(spans.map((s) => text.slice(s.start, s.end))).toEqual(["Leading space.", "Trailing too.", "Last one"]);
    for (const s of spans) {
      expect(text[s.start]).toMatch(/\S/);
      expect(text[s.end - 1]).toMatch(/\S/);
    }
  });

  it("returns nothing for empty or blank text", () => {
    expect(sentenceSpans("")).toEqual([]);
    expect(sentenceSpans("  \n\n ")).toEqual([]);
  });
});

describe("spanAt", () => {
  const text = "One. Two. Three.";
  const spans = sentenceSpans(text);

  it("finds the span containing a position", () => {
    expect(spanAt(spans, 0)).toEqual(spans[0]);
    expect(spanAt(spans, text.indexOf("Two") + 1)).toEqual(spans[1]);
  });

  it("returns the last span past the end, and null with no spans", () => {
    expect(spanAt(spans, 999)).toEqual(spans[2]);
    expect(spanAt([], 0)).toBeNull();
  });
});

describe("sentenceStartAtOrBefore", () => {
  const text = "One. Two words here. Three.";

  it("snaps back to the start of the sentence", () => {
    expect(sentenceStartAtOrBefore(text, text.indexOf("words"))).toBe(text.indexOf("Two"));
    expect(sentenceStartAtOrBefore(text, text.indexOf("Three"))).toBe(text.indexOf("Three"));
    expect(sentenceStartAtOrBefore(text, 0)).toBe(0);
  });
});

describe("sentences over the real book", () => {
  it("covers every chunk with ordered, in-bounds spans and loses no text", () => {
    for (const chunk of book.chunks) {
      const spans = sentenceSpans(chunk.text);
      expect(spans.length).toBeGreaterThan(0);
      let prevEnd = 0;
      for (const s of spans) {
        expect(s.start).toBeGreaterThanOrEqual(prevEnd);
        expect(s.end).toBeGreaterThan(s.start);
        expect(s.end).toBeLessThanOrEqual(chunk.text.length);
        prevEnd = s.end;
      }
      const kept = spans.map((s) => chunk.text.slice(s.start, s.end)).join("");
      expect(kept.replace(/\s/g, "")).toBe(chunk.text.replace(/\s/g, ""));
    }
  });
});

describe("page offsets", () => {
  const pages = paginate(book, { charsPerLine: 60, lines: 22 });

  it("gives every item the offset of its text within the chunk", () => {
    for (const page of pages) {
      for (const item of page.items) {
        const chunkText = book.chunks[item.chunk].text;
        expect(chunkText.slice(item.offset, item.offset + item.text.length)).toBe(item.text);
      }
    }
  });

  it("maps a sentence start to the page that shows it", () => {
    for (const chunk of book.chunks.filter((_, i) => i % 7 === 0)) {
      for (const s of sentenceSpans(chunk.text)) {
        const page = pages[pageOfOffset(pages, chunk.index, s.start)];
        const holds = page.items.some(
          (item) => item.chunk === chunk.index && s.start >= item.offset && s.start < item.offset + item.text.length,
        );
        expect(holds).toBe(true);
      }
    }
  });
});
