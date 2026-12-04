import { describe, expect, it } from "vitest";
import { addDone, isMathsBook } from "./done";

describe("addDone", () => {
  it("adds a unit under its lesson and skips repeats", () => {
    const one = addDone(null, 4, "2")!;
    expect(JSON.parse(one)).toEqual({ "4": ["2"] });
    expect(addDone(one, 4, "2")).toBeNull();
    expect(JSON.parse(addDone(one, 4, "5")!)).toEqual({ "4": ["2", "5"] });
    expect(JSON.parse(addDone(one, 6, "1")!)).toEqual({ "4": ["2"], "6": ["1"] });
  });
  it("recovers from bad stored data", () => {
    expect(JSON.parse(addDone("{oops", 1, "0")!)).toEqual({ "1": ["0"] });
    expect(JSON.parse(addDone("[1]", 1, "0")!)).toEqual({ "1": ["0"] });
  });
});

describe("isMathsBook", () => {
  it("spots maths codes only", () => {
    expect(["jemh1", "fegp1", "lhmh2", "iemh1"].every(isMathsBook)).toBe(true);
    expect(["jesc1", "kech1", "leph1"].some(isMathsBook)).toBe(false);
  });
});
