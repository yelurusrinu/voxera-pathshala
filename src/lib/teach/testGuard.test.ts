import { describe, expect, it } from "vitest";
import { correctTexts, leaksAnswer } from "./testGuard";

const items = [
  { q: "Which gas is given off?", options: ["Oxygen", "Hydrogen gas", "Nitrogen"], correct: 1, chapter: 1 },
  { q: "What is rust?", a: "Hydrated iron(III) oxide", chapter: 1 },
  { q: "Pick one", options: ["A", "B"], answer: 0 },
];

describe("testGuard", () => {
  it("collects stored correct answers in every shape", () => {
    expect(correctTexts(items).sort()).toEqual(["A", "Hydrated iron(III) oxide", "Hydrogen gas"].sort());
    expect(correctTexts(null)).toEqual([]);
  });
  it("spots an answer that gives the correct option away, ignoring case and punctuation", () => {
    expect(leaksAnswer("The gas is hydrogen-gas, of course.", items)).toBe(true);
    expect(leaksAnswer("Think about which gas burns with a pop.", items.slice(0, 2))).toBe(false);
    expect(leaksAnswer("It is HYDRATED IRON (III) OXIDE", items)).toBe(true);
    expect(leaksAnswer("A gas is a state of matter.", [items[2]])).toBe(false);
    expect(leaksAnswer("The answer is 4.", [{ a: "4" }])).toBe(true);
  });
});
