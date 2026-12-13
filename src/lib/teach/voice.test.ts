import { describe, expect, it } from "vitest";
import { parseBoardCommand, parseTeachCommand, parseViewCommand } from "./voice";

describe("parseBoardCommand", () => {
  it.each([
    ["Show it on the board", "show"],
    ["can you show that on the board please", "show"],
    ["write it", "show"],
    ["Write that down.", "show"],
    ["बोर्ड पर लिखो", "show"],
    ["why?", "why"],
    ["but why", "why"],
    ["I'm stuck", "why"],
    ["next", "next"],
    ["next step please", "next"],
    ["repeat that", "repeat"],
    ["once more", "repeat"],
    ["let me try", "try"],
    ["my turn", "try"],
  ])("%s -> %s", (heard, want) => expect(parseBoardCommand(heard)).toBe(want));

  it("ignores ordinary questions and long sentences", () => {
    expect(parseBoardCommand("why does iron rust when it is left in moist air for days")).toBeNull();
    expect(parseBoardCommand("go back")).toBeNull();
    expect(parseBoardCommand("what is a balanced equation")).toBeNull();
    expect(parseBoardCommand("write a note")).toBeNull();
  });

  it("leaves the teach command parser unchanged", () => {
    expect(parseTeachCommand("go back")).toBe("back");
    expect(parseTeachCommand("write it")).toBeNull();
  });
});

describe("spoken view commands", () => {
  it("opens Teach me, the book or the text by voice", () => {
    const cases: [string, string][] = [
      ["Teach me", "teach"], ["open teach me please", "teach"], ["show me worked examples", "teach"], ["step by step", "teach"],
      ["सिखाओ", "teach"], ["నేర్పించు", "teach"], ["show the book", "book"], ["open the original pages", "book"],
      ["किताब दिखाओ", "book"], ["show text", "text"], ["open the plain text", "text"],
    ];
    for (const [said, want] of cases) expect(parseViewCommand(said), said).toBe(want);
  });

  it("ignores doubts that only mention these words", () => {
    for (const said of ["can you teach me why iron rusts", "what does the book say about rust", "explain this text", "teach me the meaning of oxidation in detail please"]) {
      expect(parseViewCommand(said), said).toBeNull();
    }
  });
});
