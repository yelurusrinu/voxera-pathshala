import { describe, expect, it } from "vitest";
import {
  buildGreeting,
  buildInstructions,
  initialContext,
  recordCheck,
  retellRule,
  setLearner,
  setStudent,
  toRevise,
  type BookBrief,
} from "./manager";

const textbook: BookBrief = {
  kind: "textbook",
  title: "Electricity",
  author: "Voxera Pathshala",
  language: "English",
  chapters: [{ title: "Lesson 1 — What is electric current?", firstChunk: 0, lastChunk: 5 }],
};
const story: BookBrief = { ...textbook, kind: "story", title: "Alice", author: "Carroll" };

describe("study progress", () => {
  it("keeps the latest result for each idea", () => {
    let s = recordCheck(initialContext(), "Ohm's law", "revise", 1);
    s = recordCheck(s, "ohm's LAW", "understood", 2);
    s = recordCheck(s, "Electric current", "partly", 3);
    expect(s.checks.map((c) => [c.idea, c.result])).toEqual([
      ["ohm's LAW", "understood"],
      ["Electric current", "partly"],
    ]);
    expect(toRevise(s, 4).map((c) => c.idea)).toEqual(["Electric current"]);
  });

  it("ignores an empty idea or learner", () => {
    const s = initialContext();
    expect(recordCheck(s, "  ", "understood", 1)).toBe(s);
    expect(setLearner(s, " ")).toBe(s);
    expect(setLearner(s, " Class 10 ").learner).toBe("Class 10");
  });
});

describe("textbook instructions", () => {
  it("teaches and checks understanding for textbooks only", () => {
    const study = buildInstructions(initialContext(), textbook);
    expect(study).toMatch(/patient voice tutor/);
    expect(study).toMatch(/one example from daily life in India/);
    expect(study).toMatch(/When the app says a lesson has ended/);
    expect(study).not.toMatch(/Spoiler guard/);
    const reading = buildInstructions(initialContext(), story);
    expect(reading).not.toMatch(/lesson has ended/);
    expect(reading).toMatch(/Spoiler guard/);
  });

  it("asks for the learner's level until it is known, then uses it", () => {
    expect(buildInstructions(initialContext(), textbook)).toMatch(/class or exam is not known yet/);
    const known = setLearner(initialContext(), "Class 7");
    expect(buildInstructions(known, textbook)).toMatch(/The learner: Class 7\./);
  });

  it("lists ideas to revise", () => {
    const s = recordCheck(initialContext(), "Series circuits", "revise", 1);
    expect(buildInstructions(s, textbook)).toMatch(/still needs to revise: Series circuits/);
  });

  it("greets a new learner by asking class or exam before reading", () => {
    const greeting = buildGreeting(initialContext(), textbook);
    expect(greeting).toMatch(/which class they are in or which exam/);
    expect(greeting).toMatch(/Do not read yet/);
    expect(buildGreeting(setLearner(initialContext(), "Class 10"), textbook)).toMatch(/call read_passage with from=next/);
  });

  it("greets a known student by name without asking their class", () => {
    const s = setStudent(initialContext(), { name: "Asha Rao", grade: 10, medium: "English" });
    expect(s.learner).toBe("Class 10");
    expect(setStudent(s, { name: "Asha Rao", grade: 10, medium: "English" })).toBe(s);
    const greeting = buildGreeting(s, textbook);
    expect(greeting).toMatch(/Namaste Asha! Ready to begin Lesson 1/);
    expect(greeting).toMatch(/Start from Chapter 1|start from Chapter 1/);
    expect(greeting).toMatch(/Never ask which class/);
    expect(greeting).not.toMatch(/which class they are in/);
    const back = buildGreeting({ ...s, furthestRead: 3, position: 4 }, textbook);
    expect(back).toMatch(/where you stopped/);
    expect(buildGreeting(setStudent(initialContext(), { name: "Asha", grade: 8, medium: "Hindi" }), textbook)).toMatch(/Speak in Hindi/);
  });

  it("teaches in another language instead of retelling a story", () => {
    expect(retellRule("Telugu", "English", "textbook")).toMatch(/teacher explaining this English textbook/);
    expect(retellRule("Telugu", "English", "story")).toMatch(/storyteller/);
  });
});
