import { describe, expect, it } from "vitest";
import { parseBoardCommand, parseTeachCommand } from "./voice";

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
