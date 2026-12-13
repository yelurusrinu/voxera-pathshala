import { describe, expect, it } from "vitest";
import { advanceChapter, chapterRecords, finishByReading, pdfPageChunk, chunkPdfPage, type ChapterProgress } from "./progress";

const chapters = [
  { firstChunk: 0, lastChunk: 4 },
  { firstChunk: 5, lastChunk: 9 },
  { firstChunk: 10, lastChunk: 14 },
];
const none: ChapterProgress = {};
const reading = { position: 0, lastBlockSize: 0, furthestRead: -1, spoilerGuard: true, resumeOffset: null as number | null, ...none };

describe("advanceChapter", () => {
  it("only touches the chapter that holds the passage", () => {
    const s = advanceChapter(none, chapters, 12);
    expect(s.chapterFurthest).toEqual({ 2: 12 });
    expect(chapterRecords(s, chapters)).toEqual([{ index: 2, furthest: 3, finished: false }]);
  });

  it("never moves backwards", () => {
    const s = advanceChapter(none, chapters, 8);
    expect(advanceChapter(s, chapters, 6)).toBe(s);
  });

  it("finishes only when the last passage is reached with finished set", () => {
    expect(advanceChapter(none, chapters, 9).finishedChapters).toBeUndefined();
    expect(advanceChapter(none, chapters, 8, true).finishedChapters).toBeUndefined();
    expect(advanceChapter(none, chapters, 9, true).finishedChapters).toEqual([1]);
  });
});

describe("finishByReading", () => {
  it("finishes a chapter once reading moves past its last passage", () => {
    const s = { ...reading, ...advanceChapter(none, chapters, 4), position: 4, lastBlockSize: 1 };
    expect(finishByReading(s, chapters).finishedChapters).toEqual([0]);
  });

  it("does not finish from a jump or an interrupted last passage", () => {
    const jumped = { ...reading, position: 4, lastBlockSize: 0, chapterFurthest: { 0: 4 } };
    expect(finishByReading(jumped, chapters)).toBe(jumped);
    const cut = { ...reading, position: 4, lastBlockSize: 1, resumeOffset: 30, chapterFurthest: { 0: 4 } };
    expect(finishByReading(cut, chapters)).toBe(cut);
  });

  it("does not finish earlier chapters when reading starts in a later one", () => {
    const s = { ...reading, ...advanceChapter(none, chapters, 10), position: 10, lastBlockSize: 1, furthestRead: 10 };
    expect(chapterRecords(finishByReading(s, chapters), chapters)).toEqual([{ index: 2, furthest: 1, finished: false }]);
  });
});

describe("pdfPageChunk", () => {
  it("maps page k of n to its share of the chapter's passages", () => {
    expect(pdfPageChunk(chapters[1], 1, 20)).toBe(-1);
    expect(pdfPageChunk(chapters[1], 1, 10)).toBe(5);
    expect(pdfPageChunk(chapters[1], 4, 10)).toBe(6);
    expect(pdfPageChunk(chapters[1], 8, 10)).toBe(8);
    expect(pdfPageChunk(chapters[1], 10, 10)).toBe(9);
  });
});

describe("chunkPdfPage", () => {
  const span = { firstChunk: 10, lastChunk: 19 };
  it("maps passages through the chapter onto its pages", () => {
    expect(chunkPdfPage(span, 10, 16)).toBe(1);
    expect(chunkPdfPage(span, 14, 16)).toBe(8);
    expect(chunkPdfPage(span, 19, 16)).toBe(16);
  });
  it("ignores passages outside the chapter", () => {
    expect(chunkPdfPage(span, 9, 16)).toBe(-1);
    expect(chunkPdfPage(span, 12, 0)).toBe(-1);
  });
});
