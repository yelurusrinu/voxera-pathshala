import { describe, expect, it } from "vitest";
import { advanceDrill, buildStateNote, currentLesson, drillNote, endDrill, initialContext, startDrill, type BookBrief } from "./manager";

const book: BookBrief = {
  kind: "textbook",
  title: "Light",
  author: "Voxera Pathshala",
  language: "English",
  chapters: [
    { title: "Lesson 1 — Sources of light", firstChunk: 0, lastChunk: 2 },
    { title: "Lesson 2 — Shadows", firstChunk: 3, lastChunk: 5 },
  ],
  notes: [
    { points: ["p"], words: [], map: { label: "m" }, quiz: [{ q: "Name a luminous object.", a: "The Sun." }] },
    { points: ["p"], words: [], map: { label: "m" }, quiz: [{ q: "When does a shadow form?", a: "When an opaque object blocks light." }] },
  ],
};

const quiz = { kind: "quiz" as const, next: 0, items: [{ idea: "q1", chapter: 0, q: "Q1?", a: "A1" }, { idea: "q2", chapter: 0, q: "Q2?", a: "A2" }] };

describe("quiz and revision drills", () => {
  it("steps through the items and ends after the last", () => {
    let s = startDrill(initialContext(), quiz);
    expect(s.drill?.next).toBe(0);
    s = advanceDrill(s);
    expect(s.drill?.next).toBe(1);
    s = advanceDrill(s, "A2?");
    expect(s.drill?.next).toBe(2);
    expect(s.drill?.answers).toEqual([null, "A2?"]);
    expect(advanceDrill(s)).toBe(s);
    expect(endDrill(s).drill).toBeNull();
    expect(startDrill(initialContext(), { ...quiz, items: [] }).drill).toBeUndefined();
  });

  it("finds the lesson being studied, including one just finished", () => {
    const s = initialContext();
    expect(currentLesson(s, book)).toBe(0);
    expect(currentLesson({ ...s, furthestRead: 1, position: 1, lastBlockSize: 1 }, book)).toBe(0);
    expect(currentLesson({ ...s, furthestRead: 2, position: 2, lastBlockSize: 1 }, book)).toBe(0);
    expect(currentLesson({ ...s, furthestRead: 3, position: 3, lastBlockSize: 1 }, book)).toBe(1);
  });

  it("offers the current lesson's quiz in the state note, and the drill once one runs", () => {
    const s = { ...initialContext(), learner: "Class 7", furthestRead: 4, position: 4, lastBlockSize: 1 };
    const note = buildStateNote(s, book);
    expect(note).toContain("When does a shadow form?");
    expect(note).not.toContain("When an opaque object blocks light.");
    expect(note).not.toContain("Name a luminous object.");
    const running = buildStateNote(startDrill(s, quiz), book);
    expect(running).toContain("Quiz in progress");
    expect(running).toContain("1. Q1? 2. Q2?");
    expect(running).not.toContain("A1");
    expect(buildStateNote(s, { ...book, kind: "story" })).not.toContain("quiz");
  });

  it("words revision and question-less quizzes differently", () => {
    expect(drillNote({ kind: "revise", next: 0, items: [{ idea: "Ohm's law", chapter: 0 }] })).toMatch(/Revision in progress.*1\. Ohm's law/);
    expect(drillNote({ kind: "quiz", next: 0, items: [{ idea: "x", chapter: 0 }] })).toContain("Ask 1 short questions");
  });
});
