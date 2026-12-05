import { describe, expect, it } from "vitest";
import { alignTries, atEnd, boardNote, chipLabels, initialBoard, isWaiting, laterTry, nextLabel, reduceBoard, showsAnswer, splitProse, stepCounter, stepView, type BoardAction, type BoardState } from "./board";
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
  it("treats titles with one-letter words as prose", () => {
    expect(splitProse("Factorising a quadratic")).toEqual([{ math: false, text: "Factorising a quadratic" }]);
    expect(splitProse("Find a and b")).toEqual([
      { math: false, text: "Find a and " },
      { math: true, text: "b" },
    ]);
    expect(splitProse("I can do it")).toEqual([{ math: false, text: "I can do it" }]);
    expect(splitProse("Example 3")).toEqual([{ math: false, text: "Example 3" }]);
    expect(splitProse("Step-by-step")).toEqual([{ math: false, text: "Step-by-step" }]);
  });
  it("still treats real maths as maths", () => {
    expect(splitProse("2x^2 - 5x + 3 = 0")).toEqual([{ math: true, text: "2x^2 - 5x + 3 = 0" }]);
    expect(splitProse("x = 3/2")).toEqual([{ math: true, text: "x = 3/2" }]);
    expect(splitProse("\\frac{1}{2}")).toEqual([{ math: true, text: "\\frac{1}{2}" }]);
    expect(splitProse("x")).toEqual([{ math: true, text: "x" }]);
  });
});

describe("You try with a chemical equation", () => {
  const steam: Unit = unit({
    kind: "worked_example",
    title: "Balancing the Chemical Equation for Iron Reacting with Steam",
    question: "Balance: Fe + H2O → Fe3O4 + H2",
    steps: [
      { show: "\\text{Fe} + \\text{H}_2\\text{O} \\rightarrow \\text{Fe}_3\\text{O}_4 + \\text{H}_2", say: "Start with Fe3O4.", why: "" },
      { show: "\\text{Fe} + 4\\text{H}_2\\text{O} \\rightarrow \\text{Fe}_3\\text{O}_4 + \\text{H}_2", say: "Put 4 before water.", why: "" },
      { show: "\\text{Fe} + 4\\text{H}_2\\text{O} \\rightarrow \\text{Fe}_3\\text{O}_4 + 4\\text{H}_2", say: "Make 4 molecules of hydrogen.", why: "" },
      {
        show: "3\\text{Fe} + 4\\text{H}_2\\text{O} \\rightarrow \\text{Fe}_3\\text{O}_4 + 4\\text{H}_2",
        say: "Put 3 before Fe.",
        why: "",
        tryIt: { prompt: "What is the coefficient of H2 in the fully balanced equation?", answer: "4" },
      },
    ],
  });
  const aligned = alignTries([steam]);
  const go = (...actions: BoardAction[]) => actions.reduce<BoardState>((s, a) => reduceBoard(aligned, s, a), initialBoard);

  it("moves the try to the first step that shows the answer, not an earlier 4 on water", () => {
    expect(aligned[0].steps.map((s) => Boolean(s.tryIt))).toEqual([false, false, true, false]);
  });

  it("never shows the answer above the prompt and Show me reveals the matching step", () => {
    const waiting = go({ type: "next" }, { type: "next" }, { type: "next" });
    expect(waiting.step).toBe(2);
    expect(isWaiting(aligned, waiting)).toBe(true);
    expect([0, 1, 2, 3].map((i) => stepView(aligned, waiting, i))).toEqual(["full", "full", "prompt", "hidden"]);
    expect(nextLabel(aligned, waiting)).toBe("Show me");
    const shown = reduceBoard(aligned, waiting, { type: "next" });
    expect(stepView(aligned, shown, 2)).toBe("full");
    expect(stepView(aligned, shown, 3)).toBe("hidden");
    expect(laterTry(aligned[0], 2)).toBe(false);
  });

  it("labels the last step Final answer and the end Done, with a step counter", () => {
    const last = go({ type: "next" }, { type: "next" }, { type: "next" }, { type: "skip" }, { type: "next" });
    expect(last.step).toBe(3);
    expect(stepCounter(aligned, last)).toBe("Step 4 of 4");
    expect(nextLabel(aligned, last)).toBe("Final answer");
    const end = reduceBoard(aligned, last, { type: "next" });
    expect(stepCounter(aligned, end)).toBe("Final answer");
    expect(atEnd(aligned, end)).toBe(true);
    expect(nextLabel(aligned, end)).toBe("Done");
  });

  it("keeps a try that already sits on its own answer step", () => {
    expect(alignTries(units)).toEqual(units);
    expect(showsAnswer("x = 2", { prompt: "What is x?", answer: "2" })).toBe(true);
    expect(showsAnswer("x^2 + 1 = 3", { prompt: "What is x?", answer: "2" })).toBe(false);
  });
});

describe("chip labels", () => {
  const titled = (title: string, kind: Unit["kind"] = "exercise") => unit({ title, kind });
  it("gives short distinct labels", () => {
    const labels = chipLabels([
      titled("Example 1 (i): John and Jivanti's Marbles", "worked_example"),
      titled("Activity 1.1: Burning of a Magnesium Ribbon", "figure_activity"),
      titled("In-text Question Page 6: Cleaning Magnesium Ribbon"),
      titled("In-text Question Page 6: Write Balanced Equations"),
      titled("In-text Question Page 10: Substance X"),
      titled("End-of-Chapter Exercise Question 3"),
      titled("Exercise 4.1 Question 2: Represent Situations"),
      titled("Chemical Changes in Daily Life", "idea"),
      titled("Corrosion", "definition"),
      titled("Skeletal Chemical Equation", "equation"),
      titled("Oxidation and Reduction (Redox Reactions)", "definition"),
      titled("End-of-Chapter Exercise Question 17"),
    ]);
    expect(labels).toEqual(["Example 1 (i)", "Activity 1.1", "Question p.6 (1)", "Question p.6 (2)", "Question p.10", "Ex 3", "Ex 4.1 Q2", "Chemical changes", "Corrosion", "Skeletal equation", "Oxidation & reduction", "Ex 17"]);
    for (const l of labels) expect(l).not.toContain("…");
    for (const l of labels) expect(l.length).toBeLessThanOrEqual(24);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("splitProse numbers", () => {
  it("keeps a number inside prose as text but maths numbers as maths", () => {
    expect(splitProse("Welcome to Class 9!").every((p) => !p.math)).toBe(true);
    expect(splitProse("so we get x = 5 at the end").some((p) => p.math && p.text.includes("5"))).toBe(true);
  });
});

describe("chip labels for one chapter", () => {
  it("keeps 2–3 meaningful words and stays unique", () => {
    const labels = chipLabels([
      unit({ kind: "definition", title: "Double Displacement and Precipitation Reaction" }),
      unit({ kind: "equation", title: "Double Displacement Reaction" }),
      unit({ kind: "equation", title: "Thermal Decomposition of Ferrous Sulphate" }),
      unit({ kind: "definition", title: "Chemical Reactions, Reactants, and Products" }),
      unit({ kind: "idea", title: "Chemical Changes in Daily Life" }),
    ]);
    expect(labels).toEqual(["Double displacement (1)", "Double displacement (2)", "Thermal decomposition", "Chemical reactions", "Chemical changes"]);
  });
});

describe("chip labels end on a noun", () => {
  it("uses whole short titles and finishes long ones on a noun", () => {
    const labels = chipLabels(
      [
        ["equation", "Word Equation for Magnesium Burning"],
        ["definition", "Balanced Chemical Equations"],
        ["equation", "Complete Balanced Equation with State Symbols"],
        ["equation", "Decomposition of Silver Chloride in Sunlight"],
        ["equation", "Formation of Slaked Lime"],
        ["idea", "Roots of a Quadratic Equation"],
        ["idea", "Introduction to Quadratic Equations"],
        ["worked_example", "Balancing the Chemical Equation for Iron Reacting with Steam"],
        ["equation", "Redox Reaction Example: Copper Oxide and Hydrogen"],
        ["definition", "Exothermic Reactions"],
      ].map(([kind, title]) => unit({ kind: kind as Unit["kind"], title })),
    );
    expect(labels).toEqual([
      "Word equation",
      "Balanced equations",
      "Balanced equation",
      "Silver decomposition",
      "Slaked lime formation",
      "Quadratic roots",
      "Quadratic equations",
      "Balancing equation",
      "Redox reaction",
      "Exothermic Reactions",
    ]);
  });
});
