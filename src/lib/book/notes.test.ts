import { describe, expect, it } from "vitest";
import { cleanNotes, fillNotes, notesLines, parseNumbered } from "./notes";


describe("study notes", () => {

  it("rejects notes without points or a map, and trims the map to two levels", () => {
    expect(cleanNotes({ points: [], map: { label: "x" } })).toBeNull();
    expect(cleanNotes({ points: ["a"], map: {} })).toBeNull();
    const notes = cleanNotes({
      points: ["a", 5, ""],
      words: [{ term: "t", meaning: "m" }, { term: "only" }],
      quiz: [{ q: "q?", a: "a" }, { q: "no answer" }, { q: "mc?", a: "b", options: ["a", "b", "c"], correct: 1 }, { q: "bad?", a: "x", options: ["a", "a"], correct: 0 }],
      map: { label: "c", children: [{ label: "b", children: [{ label: "l", children: [{ label: "too deep" }] }] }] },
    });
    expect(notes).toEqual({
      points: ["a"],
      words: [{ term: "t", meaning: "m" }],
      quiz: [{ q: "q?", a: "a" }, { q: "mc?", a: "b", options: ["a", "b", "c"], correct: 1 }, { q: "bad?", a: "x" }],
      map: { label: "c", children: [{ label: "b", children: [{ label: "l" }] }] },
    });
  });
});

describe("notes translation", () => {
  const notes = {
    points: ["Plants make food."],
    words: [{ term: "chlorophyll", meaning: "green pigment" }],
    map: { label: "Food", children: [{ label: "Leaf", children: [{ label: "Stomata" }] }] },
    quiz: [{ q: "Who makes food?", a: "Plants.", options: ["Plants", "Cows"], correct: 0 }],
  };

  it("round-trips every text through numbered lines, keeping structure and the correct option", () => {
    const lines = notesLines(notes);
    expect(lines).toEqual(["Plants make food.", "chlorophyll", "green pigment", "Food", "Leaf", "Stomata", "Who makes food?", "Plants.", "Plants", "Cows"]);
    const out = fillNotes(notes, lines.map((l) => `T:${l}`));
    expect(out.map).toEqual({ label: "T:Food", children: [{ label: "T:Leaf", children: [{ label: "T:Stomata" }] }] });
    expect(out.quiz[0]).toEqual({ q: "T:Who makes food?", a: "T:Plants.", options: ["T:Plants", "T:Cows"], correct: 0 });
  });

  it("reads a numbered reply and leaves gaps for missing lines", () => {
    expect(parseNumbered("Here you go:\n1. మొక్కలు\n3) \"ఆకు\"\n9. extra", 3)).toEqual(["మొక్కలు", null, "ఆకు"]);
    expect(parseNumbered("1. N. కాంతి\n2. 2. నీరు", 2)).toEqual(["కాంతి", "నీరు"]);
  });
});
