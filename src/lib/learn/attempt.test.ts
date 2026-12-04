import { describe, expect, it } from "vitest";
import type { Drill } from "@/lib/context/manager";
import { chapterIndex, chapterNumber, itemsToIndexes, itemsToNumbers, drillFromAttempt, finishedDrill, packAnswers, scoreOf, testDoubtNote, wrongIndexes, type AttemptRow } from "./attempt";

const item = (n: number) => ({ idea: `i${n}`, chapter: 2, q: `Q${n}?` });
const drill = (over: Partial<Drill> = {}): Drill => ({
  kind: "quiz",
  items: [item(1), item(2), item(3)],
  next: 3,
  results: ["understood", "revise", "partly"],
  answers: ["a", "b", "c"],
  ...over,
});

describe("attempt helpers", () => {
  it("scores and finds wrong answers", () => {
    const d = drill();
    expect(scoreOf(d)).toBe(1);
    expect(wrongIndexes(d)).toEqual([1, 2]);
    expect(finishedDrill(d)).toBe(true);
    expect(packAnswers(d)[1]).toEqual({ a: "b", r: "revise" });
  });

  it("is not finished while answers are unmarked or questions remain", () => {
    expect(finishedDrill(drill({ results: ["understood", null, "partly"] }))).toBe(false);
    expect(finishedDrill(drill({ next: 1 }))).toBe(false);
  });

  it("resumes at the first unmarked question", () => {
    const row: AttemptRow = {
      id: "t1",
      bookId: "ncert-jemh1",
      chapter: 4,
      kind: "quiz",
      status: "in_progress",
      items: [item(1), item(2), item(3)],
      answers: [{ a: "x", r: "understood" }, { a: "typed but ungraded", r: null }, { a: null, r: null }],
      score: 1,
      total: 3,
      startedAt: "2026-12-04T10:00:00Z",
    };
    const d = drillFromAttempt(row)!;
    expect(d.next).toBe(1);
    expect(d.answers).toEqual(["x", null, null]);
    expect(drillFromAttempt({ ...row, items: [] })).toBeNull();
  });

  it("maps chapter index to NCERT number", () => {
    expect(chapterNumber({ ncert: { chapterFiles: [1, 2, 4] } }, 2)).toBe(4);
    expect(chapterNumber({}, 0)).toBe(1);
  });

  it("tells the tutor not to give the answer", () => {
    expect(testDoubtNote(drill({ next: 0 }))).toMatch(/Do NOT say/);
  });

  it("converts items between book index and NCERT number and back", () => {
    const book = { ncert: { chapterFiles: [1, 2, 4, 5] } };
    const items = [{ idea: "x", chapter: 2, q: "Q?", options: ["a", "b"], correct: 1 }];
    const sent = itemsToNumbers(items, book);
    expect(sent[0].chapter).toBe(4);
    expect(sent[0]).toMatchObject({ answer: "b" });
    expect(itemsToIndexes(sent, book)[0].chapter).toBe(2);
    const bare = { ...sent[0], correct: undefined };
    expect(itemsToIndexes([bare], book)[0].correct).toBe(1);
    expect(chapterIndex(book, 9)).toBe(8);
    expect(chapterIndex({}, 3)).toBe(2);
  });
});
