import { describe, expect, it } from "vitest";
import { snippet } from "./snippet";

describe("snippet", () => {
  it("centres on the match and marks it", () => {
    const text = `${"alpha ".repeat(60)}oxide forms here ${"beta ".repeat(60)}`;
    const parts = snippet(text, "oxide");
    expect(parts.some((p) => p.hit && p.text.toLowerCase() === "oxide")).toBe(true);
    expect(parts.map((p) => p.text).join("").length).toBeLessThan(260);
  });
  it("returns plain text without a query", () => {
    expect(snippet("a  b", "")).toEqual([{ text: "a b", hit: false }]);
  });
});
