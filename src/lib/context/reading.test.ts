import { describe, expect, it } from "vitest";
import { nextStartsChapter } from "./reading";

const chapters = [{ firstChunk: 0 }, { firstChunk: 19 }];
const state = { position: 0, lastBlockSize: 1, furthestRead: 0, spoilerGuard: true, resumeOffset: null };

describe("nextStartsChapter", () => {
  it("is true when the next passage opens a chapter", () => {
    expect(nextStartsChapter({ ...state, position: 18 }, chapters)).toBe(true);
  });

  it("is false when resuming part-way through a chapter's first passage", () => {
    expect(nextStartsChapter({ ...state, position: 0, resumeOffset: 304 }, chapters)).toBe(false);
    expect(nextStartsChapter({ ...state, position: 19, resumeOffset: 40 }, chapters)).toBe(false);
  });

  it("is false in the middle of a chapter", () => {
    expect(nextStartsChapter({ ...state, position: 3 }, chapters)).toBe(false);
  });
});
