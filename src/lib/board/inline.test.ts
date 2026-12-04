import { describe, expect, it } from "vitest";
import { splitInline } from "./inline";

describe("splitInline", () => {
  it.each(["Factorising a quadratic", "Balancing Fe + H2O Reaction", "Find a root of it"])("keeps %s as one prose segment", (t) => {
    expect(splitInline(t)).toEqual([{ math: false, text: t }]);
  });
  it("splits only explicit $ fragments", () => {
    expect(splitInline("Solve $x^2=4$ now")).toEqual([
      { math: false, text: "Solve " },
      { math: true, text: "x^2=4" },
      { math: false, text: " now" },
    ]);
  });
});
