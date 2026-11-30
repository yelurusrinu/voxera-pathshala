import { describe, expect, it } from "vitest";
import { addDoubt, advanceDrill, buildStateNote, dueChecks, endDrill, initialContext, markDrill, recordCheck, startDrill, toRevise, type BookBrief } from "./manager";

const DAY = 24 * 60 * 60 * 1000;

describe("spaced revision", () => {
  it("brings a missed idea back after 1, then 3, then 7 days, then marks it mastered", () => {
    let s = recordCheck(initialContext(), "Ohm's law", "revise", 0);
    expect(s.checks[0]).toMatchObject({ box: 0, due: DAY });
    expect(dueChecks(s, DAY - 1)).toHaveLength(0);
    expect(dueChecks(s, DAY)).toHaveLength(1);
    s = recordCheck(s, "Ohm's law", "understood", DAY);
    expect(s.checks[0]).toMatchObject({ box: 1, due: DAY + 3 * DAY });
    expect(toRevise(s, 2 * DAY)).toHaveLength(0);
    expect(toRevise(s, 4 * DAY)).toHaveLength(1);
    s = recordCheck(s, "Ohm's law", "understood", 4 * DAY);
    expect(s.checks[0]).toMatchObject({ box: 2, due: 11 * DAY });
    s = recordCheck(s, "Ohm's law", "understood", 11 * DAY);
    expect(s.checks[0].box).toBe(3);
    expect(s.checks[0].due).toBeUndefined();
    expect(toRevise(s, 100 * DAY)).toHaveLength(0);
  });

  it("does not promote an idea answered right again before it is due", () => {
    let s = recordCheck(initialContext(), "Ohm's law", "revise", 0);
    s = recordCheck(s, "Ohm's law", "understood", 1000);
    s = recordCheck(s, "Ohm's law", "understood", 2000);
    expect(s.checks[0]).toMatchObject({ result: "understood", box: 0, due: DAY });
  });

  it("does not schedule an idea understood the first time", () => {
    const s = recordCheck(initialContext(), "Inertia", "understood", 0);
    expect(s.checks[0].due).toBeUndefined();
  });
});

describe("drill results", () => {
  const items = [
    { idea: "q1", chapter: 0, q: "Q1?", a: "A1" },
    { idea: "q2", chapter: 1, q: "Q2?", a: "A2" },
  ];

  it("saves a whole-book test score per lesson once every answer is marked", () => {
    let s = startDrill(initialContext(), { kind: "test", items, next: 0 });
    s = markDrill(advanceDrill(s, "a"), 0, "understood", 5);
    s = advanceDrill(s, "b");
    expect(s.tests ?? []).toHaveLength(0);
    s = markDrill(s, 1, "revise", 6);
    expect(s.tests).toEqual([{ at: 6, score: 1, total: 2, lessons: [{ chapter: 0, score: 1, total: 1 }, { chapter: 1, score: 0, total: 1 }] }]);
    expect(markDrill(s, 1, "revise", 7).tests).toHaveLength(1);
  });

  it("saves what was answered when a test is closed early", () => {
    let s = startDrill(initialContext(), { kind: "test", items, next: 0 });
    s = markDrill(advanceDrill(s, "a"), 0, "understood", 5);
    s = endDrill(s, 9);
    expect(s.drill).toBeNull();
    expect(s.tests).toEqual([{ at: 9, score: 1, total: 1, lessons: [{ chapter: 0, score: 1, total: 1 }] }]);
  });

  it("saves a finished but partly graded test before a new drill replaces it", () => {
    let s = startDrill(initialContext(), { kind: "test", items, next: 0 }, 1);
    s = markDrill(advanceDrill(advanceDrill(s, "a"), "b"), 0, "understood", 2);
    s = startDrill(s, { kind: "quiz", items, next: 0 }, 3);
    expect(s.tests).toEqual([{ at: 3, score: 1, total: 1, lessons: [{ chapter: 0, score: 1, total: 1 }] }]);
    expect(s.drill).toMatchObject({ kind: "quiz", run: 3 });
  });

  it("keeps a finished drill out of the tutor's standing instructions", () => {
    const book: BookBrief = { kind: "textbook", title: "T", author: "A", language: "English", chapters: [{ title: "Lesson 1 — X", firstChunk: 0, lastChunk: 0 }] };
    let s = startDrill(initialContext(), { kind: "quiz", items: [items[0]], next: 0 });
    expect(buildStateNote(s, book)).toContain("Quiz in progress");
    s = advanceDrill(s, "a");
    expect(buildStateNote(s, book)).not.toContain("in progress");
  });
});

describe("doubts log", () => {
  it("keeps each doubt once, newest last", () => {
    let s = addDoubt(initialContext(), "What is chlorophyll?", 1, 1);
    s = addDoubt(s, "why is the sky blue", 2, 2);
    s = addDoubt(s, "what is  chlorophyll?", 1, 3);
    expect(s.doubts!.map((d) => [d.text, d.at])).toEqual([
      ["why is the sky blue", 2],
      ["what is chlorophyll?", 3],
    ]);
  });
});
