import { describe, expect, it } from "vitest";
import { initialContext, recordCheck } from "./context/manager";
import { alreadyChecked, detectLearner, finishedChapter, ideaOf, isSkip, parseResult } from "./study";

const chapters = [
  { index: 0, title: "Lesson 1 — What is electric current?", firstChunk: 0, lastChunk: 1 },
  { index: 1, title: "Lesson 2 — Potential difference: what pushes the charge", firstChunk: 2, lastChunk: 3 },
];

describe("detectLearner", () => {
  it.each([
    ["Class 10", "Class 10"],
    ["I'm in 8th class", "Class 8"],
    ["10th", "Class 10"],
    ["7", "Class 7"],
    ["నేను పదో తరగతి", "Class 10"],
    ["9వ తరగతి", "Class 9"],
    ["मैं आठवीं कक्षा में हूँ", "Class 8"],
    ["कक्षा 6", "Class 6"],
    ["preparing for UPSC", "UPSC aspirant"],
    ["TSPSC group 2", "TSPSC aspirant"],
    ["B.Com first year", "College student"],
    ["Competitive exam", "Competitive exam aspirant"],
  ])("%s → %s", (said, learner) => {
    expect(detectLearner(said)).toBe(learner);
  });

  it("ignores ordinary sentences", () => {
    expect(detectLearner("what is resistance?")).toBeNull();
    expect(detectLearner("I read the 1st lesson yesterday and did not understand it")).toBeNull();
    expect(detectLearner("पहली बार पढ़ रहा हूँ")).toBeNull();
  });
});

describe("lesson checks", () => {
  it("names the idea after the lesson title", () => {
    expect(ideaOf(chapters[0])).toBe("What is electric current");
    expect(ideaOf({ title: "Article 14 — Equality before law" })).toBe("Article 14 — Equality before law");
    expect(ideaOf({ title: "పాఠం 2 — ఆకు: మొక్క యొక్క ఆహార కర్మాగారం" })).toBe("ఆకు: మొక్క యొక్క ఆహార కర్మాగారం");
  });

  it("finds the lesson that just ended", () => {
    const s = { ...initialContext(), position: 1, lastBlockSize: 1, furthestRead: 1 };
    expect(finishedChapter(s, chapters)?.index).toBe(0);
    expect(finishedChapter({ ...s, position: 0, furthestRead: 0 }, chapters)).toBeNull();
    expect(finishedChapter(initialContext(), chapters)).toBeNull();
  });

  it("remembers a lesson already checked", () => {
    const s = recordCheck({ ...initialContext(), position: 1 }, "What is electric current", "understood", 1);
    expect(alreadyChecked(s, chapters[0])).toBe(true);
    expect(alreadyChecked(s, chapters[1])).toBe(false);
  });

  it("treats go-on replies as skipping the check", () => {
    expect(isSkip("Go on")).toBe(true);
    expect(isSkip("ముందుకు")).toBe(true);
    expect(isSkip("Current is the flow of charge")).toBe(false);
  });

  it("reads the judge's result", () => {
    expect(parseResult('{"result":"partly"}')).toBe("partly");
    expect(parseResult('{"result":"great"}')).toBeNull();
    expect(parseResult("not json")).toBeNull();
  });
});
