import { describe, expect, it } from "vitest";
import { atEnd, boardNote, initialBoard, isWaiting, reduceBoard, splitProse, stepView, type BoardAction, type BoardState } from "./board";
import type { Unit } from "./types";

const unit = (over: Partial<Unit>): Unit => ({ kind: "idea", title: "Idea", say: ["An idea."], show: [], known: [], steps: [], hints: [], solution: [], ...over });
const units: Unit[] = [
  unit({}),
  unit({
    kind: "worked_example",
    title: "Example 1",
    question: "Find x.",
    steps: [
      { show: "x + 1 = 3", say: "Write the equation.", why: "" },
      { show: "x = 2", say: "Take 1 away.", why: "Both sides lose 1.", tryIt: { prompt: "What is x?", answer: "2" } },
    ],
    finalAnswer: "x = 2",
  }),
  unit({ kind: "exercise", title: "Ex 1", question: "Q", hints: ["h1", "h2"] }),
];
const play = (...actions: BoardAction[]) => actions.reduce<BoardState>((s, a) => reduceBoard(units, s, a), initialBoard);

describe("board state", () => {
  it("opens the You-try input on a tryIt step and never marks it solved by Next", () => {
    const s = play({ type: "unit", index: 1 }, { type: "next" }, { type: "next" });
    expect(s.step).toBe(1);
    expect(isWaiting(units, s)).toBe(true);
    const shown = reduceBoard(units, s, { type: "next" });
    expect(shown.skipped).toEqual([1]);
    expect(shown.solved).toEqual([]);
    expect(isWaiting(units, shown)).toBe(false);
    expect(shown.step).toBe(1);
  });

  it("shows only the prompt of a waiting step, and the full step after a correct answer or Show me", () => {
    const waiting = play({ type: "unit", index: 1 }, { type: "next" }, { type: "next" });
    expect(stepView(units, waiting, 0)).toBe("full");
    expect(stepView(units, waiting, 1)).toBe("prompt");
    expect(stepView(units, reduceBoard(units, waiting, { type: "solve" }), 1)).toBe("full");
    expect(stepView(units, reduceBoard(units, waiting, { type: "skip" }), 1)).toBe("full");
    expect(stepView(units, reduceBoard(units, waiting, { type: "next" }), 1)).toBe("full");
    expect(stepView(units, reduceBoard(units, waiting, { type: "back" }), 1)).toBe("hidden");
  });

  it("marks solved only through solve, and only while waiting", () => {
    const s = play({ type: "unit", index: 1 }, { type: "next" }, { type: "next" }, { type: "solve" });
    expect(s.solved).toEqual([1]);
    expect(reduceBoard(units, play({ type: "unit", index: 1 }), { type: "solve" }).solved).toEqual([]);
  });

  it("moves through steps, the final answer and units, and back", () => {
    const s = play({ type: "unit", index: 1 }, { type: "next" }, { type: "next" }, { type: "skip" }, { type: "next" });
    expect(s.step).toBe(2);
    const n = reduceBoard(units, s, { type: "next" });
    expect(n.unit).toBe(2);
    expect(atEnd(units, n)).toBe(true);
    expect(reduceBoard(units, n, { type: "back" }).unit).toBe(1);
    expect(play({ type: "unit", index: 1 }, { type: "next" }, { type: "back" }).step).toBe(-1);
  });

  it("chip selection changes the unit at once and resets the step", () => {
    const s = play({ type: "unit", index: 1 }, { type: "next" }, { type: "unit", index: 0 });
    expect(s).toMatchObject({ unit: 0, step: -1, solved: [], skipped: [] });
    expect(s.nav).toBe(3);
  });

  it("runs the exercise hint ladder up to the last hint", () => {
    expect(play({ type: "unit", index: 2 }, { type: "hint" }, { type: "hint" }, { type: "hint" }).hints).toBe(2);
  });

  it("tells the tutor to wait for the student on a tryIt step", () => {
    const s = play({ type: "unit", index: 1 }, { type: "next" }, { type: "next" });
    const note = boardNote(units, s, "en", false);
    expect(note).toContain("do not give the answer");
    expect(note).not.toContain("x equals two");
  });
});

describe("splitProse", () => {
  it("keeps words as text and maths as maths", () => {
    expect(splitProse("Let the number of marbles John had be x.")).toEqual([
      { math: false, text: "Let the number of marbles John had be " },
      { math: true, text: "x" },
      { math: false, text: "." },
    ]);
    expect(splitProse("\\text{Product } = (x - 5)(40 - x)")).toEqual([
      { math: false, text: " Product  " },
      { math: true, text: " = (x - 5)(40 - x)" },
    ]);
    expect(splitProse("the area is $x^2$ here")).toEqual([
      { math: false, text: "the area is " },
      { math: true, text: "x^2" },
      { math: false, text: " here" },
    ]);
    expect(splitProse("x^2 - 45x + 324 = 0")).toEqual([{ math: true, text: "x^2 - 45x + 324 = 0" }]);
  });
});
