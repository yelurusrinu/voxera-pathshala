import { describe, expect, it } from "vitest";
import { partialPercent, readText, percentOf, serverFacts } from "./serverProgress";

const rec = (chapter: number, furthest: number, finished: boolean) => ({ bookId: "ncert-x", chapter, furthest, finished, updatedAt: "" });

describe("serverFacts", () => {
  it("counts finished chapters and the furthest chapter", () => {
    const f = serverFacts([rec(1, 4, true), rec(2, 1, false), rec(3, 0, false)]);
    expect(f.finished.get("ncert-x")).toBe(1);
    expect(f.reached.get("ncert-x")).toBe(3);
    expect(f.started.has("ncert-x")).toBe(true);
  });
  it("percent is capped and safe", () => {
    expect(percentOf(3, 12)).toBe(25);
    expect(percentOf(5, 4)).toBe(100);
    expect(percentOf(1, 0)).toBe(0);
  });
});

describe("partialPercent", () => {
  it("moves with pages read inside an unfinished chapter", () => {
    const passages = new Map([[1, 10], [2, 10]]);
    expect(partialPercent([rec(1, 10, true), rec(2, 5, false)], passages, 4)).toBe(37.5);
    expect(partialPercent([rec(1, 1, false)], passages, 10)).toBe(1);
    expect(readText(0.3)).toBe("Just started");
    expect(readText(37.5)).toBe("38% read");
    expect(partialPercent([rec(1, 3, false)], new Map(), 4)).toBe(0);
  });
});
