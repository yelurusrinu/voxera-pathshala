import { describe, expect, it } from "vitest";
import { HttpError } from "./httpError";
import { optionalBookId, parseAnswers, parseDoubtInput, parseProgressInput, parseTeachDone, parseTestInput, parseTestPatch, parseTestQuery, assertBookChapter, isRight, scoreAnswers } from "./learnRules";

const fails = (fn: () => unknown) => expect(fn).toThrow(HttpError);
const item = { q: "What is 2 + 2?", options: ["3", "4"], answer: "4", chapter: 2 };

describe("learn input", () => {
  it("progress needs a book, chapter, furthest and finished", () => {
    expect(parseProgressInput({ bookId: "ncert-hegp1", chapter: 2, furthest: 5, finished: true, extra: 1 })).toEqual({ bookId: "ncert-hegp1", chapter: 2, furthest: 5, finished: true });
    fails(() => parseProgressInput({ bookId: "../etc", chapter: 2, furthest: 5, finished: true }));
    fails(() => parseProgressInput({ bookId: "ncert-hegp1", chapter: 1.5, furthest: 5, finished: true }));
    fails(() => parseProgressInput({ bookId: "ncert-hegp1", chapter: 2, furthest: -1, finished: true }));
    fails(() => parseProgressInput({ bookId: "ncert-hegp1", chapter: 2, furthest: 1, finished: "yes" }));
    fails(() => parseProgressInput(null));
  });

  it("tests need 1 to 100 well-formed items with chapter numbers", () => {
    expect(parseTestInput({ bookId: "ncert-hegp1", kind: "test", items: [item] })).toMatchObject({ chapter: null, kind: "test" });
    fails(() => parseTestInput({ bookId: "ncert-hegp1", kind: "exam", items: [item] }));
    fails(() => parseTestInput({ bookId: "ncert-hegp1", kind: "quiz", items: [] }));
    fails(() => parseTestInput({ bookId: "ncert-hegp1", kind: "quiz", items: Array(101).fill(item) }));
    fails(() => parseTestInput({ bookId: "ncert-hegp1", kind: "quiz", items: [{ q: "no chapter" }] }));
    fails(() => parseTestInput({ bookId: "ncert-hegp1", kind: "quiz", items: [{ ...item, q: "x".repeat(250_000) }] }));
  });

  it("answers are {a, r} pairs", () => {
    expect(parseAnswers([{ a: "4", r: "understood" }, { a: null, r: null }, {}])).toEqual([
      { a: "4", r: "understood" },
      { a: null, r: null },
      { a: null, r: null },
    ]);
    fails(() => parseAnswers([{ a: "4", r: "right" }]));
    fails(() => parseAnswers({ 0: { a: "4" } }));
    fails(() => parseAnswers([{ a: { nested: true }, r: null }]));
  });

  it("finishing a test does not need a score; the server works it out", () => {
    expect(parseTestPatch({ status: "done", score: 3, total: 5 })).toEqual({ status: "done", score: 3, total: 5 });
    expect(parseTestPatch({ status: "done" })).toEqual({ status: "done" });
    fails(() => parseTestPatch({ status: "abandoned" }));
    fails(() => parseTestPatch({}));
  });

  it("doubts and teach-done are checked", () => {
    expect(parseDoubtInput({ bookId: "ncert-hegp1", chapter: 2, source: "test", question: "  Why?\u0007 " })).toMatchObject({ question: "Why?", answer: null });
    fails(() => parseDoubtInput({ bookId: "ncert-hegp1", chapter: 2, source: "chat", question: "Why?" }));
    fails(() => parseDoubtInput({ bookId: "ncert-hegp1", chapter: 2, source: "lesson", question: "x".repeat(1001) }));
    expect(parseTeachDone({ bookId: "ncert-hegp1", chapter: 2, unitId: "0" })).toEqual({ bookId: "ncert-hegp1", chapter: 2, unitId: "0" });
    fails(() => parseTeachDone({ bookId: "ncert-hegp1", chapter: 2, unitId: "<script>" }));
  });

  it("query strings are checked", () => {
    expect(parseTestQuery(new URLSearchParams("status=in_progress"))).toEqual({ bookId: null, status: "in_progress" });
    fails(() => parseTestQuery(new URLSearchParams("status=all")));
    expect(optionalBookId(new URLSearchParams(""))).toBeNull();
    fails(() => optionalBookId(new URLSearchParams("bookId=a/b")));
  });
});

describe("server-side score (v7 rule)", () => {
  const open = { q: "Why?", chapter: 1 };
  it("checks option items against the stored answer, whatever r says", () => {
    expect(isRight(item, { a: "4", r: null })).toBe(true);
    expect(isRight(item, { a: 1, r: null })).toBe(true);
    expect(isRight(item, { a: "3", r: "understood" })).toBe(false);
    expect(isRight({ ...item, answer: 1 }, { a: "4", r: null })).toBe(true);
    expect(isRight(item, { a: null, r: "understood" })).toBe(false);
    expect(isRight(item, { a: "four", r: "understood" })).toBe(true);
  });
  it("open items count only when the tutor marked them understood", () => {
    expect(isRight(open, { a: "because", r: "understood" })).toBe(true);
    expect(isRight(open, { a: "because", r: "partly" })).toBe(false);
    expect(isRight(open, undefined)).toBe(false);
  });
  it("total is always the number of questions", () => {
    expect(scoreAnswers([item, open, open], [{ a: "4", r: null }, { a: "x", r: "understood" }])).toEqual({ score: 2, total: 3 });
  });
});

describe("book and chapter must exist", () => {
  const lookup = async (id: string) => (id === "ncert-keph2" ? 14 : null);
  it("refuses unknown books and chapters past the last one", async () => {
    await expect(assertBookChapter(lookup, "ncert-keph2", 14, "u1")).resolves.toBeUndefined();
    await expect(assertBookChapter(lookup, "ncert-keph2", null, "u1")).resolves.toBeUndefined();
    await expect(assertBookChapter(lookup, "ncert-keph2", 15, "u1")).rejects.toThrow(HttpError);
    await expect(assertBookChapter(lookup, "made-up", 1, "u1")).rejects.toMatchObject({ status: 400, code: "unknown_book" });
  });
});
