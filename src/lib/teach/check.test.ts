import { describe, expect, it } from "vitest";
import { checkAnswer, checkArithmetic, evaluate } from "./check";
import { atomTable } from "./chem";

describe("evaluate", () => {
  it("handles fractions, powers, roots and implicit multiplication", () => {
    expect(evaluate("3/2")).toBe(1.5);
    expect(evaluate("2x^2 - 5x + 3", { x: 1 })).toBe(0);
    expect(evaluate("2√3")).toBeCloseTo(3.4641, 4);
    expect(evaluate("\\frac{-b}{2a}", { a: 2, b: -5 })).toBe(1.25);
    expect(evaluate("(2x-3)(x-1)", { x: 2 })).toBe(1);
    expect(evaluate("-x^2", { x: 3 })).toBe(-9);
    expect(evaluate("2 +")).toBeNull();
  });
});

describe("checkAnswer", () => {
  it("accepts equivalent numeric forms", () => {
    expect(checkAnswer("1.5", "3/2").correct).toBe(true);
    expect(checkAnswer("6/4", "3/2").correct).toBe(true);
    expect(checkAnswer("0.67", "2/3").correct).toBe(true);
    expect(checkAnswer("0.5", "0.54").correct).toBe(false);
    expect(checkAnswer("x = 12", "12").correct).toBe(true);
    expect(checkAnswer("12 m", "12").correct).toBe(true);
    expect(checkAnswer("₹ 750", "750").correct).toBe(true);
    expect(checkAnswer("13", "12").correct).toBe(false);
  });

  it("accepts roots in any order and with x= prefixes", () => {
    expect(checkAnswer("1, 3/2", "3/2, 1").correct).toBe(true);
    expect(checkAnswer("x=1 and x = 1.5", "3/2, 1").correct).toBe(true);
    expect(checkAnswer("1", "3/2, 1")).toEqual({ correct: false, partCount: { given: 1, want: 2 } });
  });

  it("accepts equivalent expressions and equations", () => {
    expect(checkAnswer("(x-1)(2x-3)", "(2x-3)(x-1)").correct).toBe(true);
    expect(checkAnswer("x^2 - 45x + 324 = 0", "x^2-45x+324=0").correct).toBe(true);
    expect(checkAnswer("-x^2+45x-324=0", "x^2-45x+324=0").correct).toBe(true);
    expect(checkAnswer("x^2+45x-324=0", "x^2-45x+324=0").correct).toBe(false);
  });

  it("uses the accept list and reports empty input", () => {
    expect(checkAnswer("not quadratic", "no", ["not quadratic", "not a quadratic equation"]).correct).toBe(true);
    expect(checkAnswer("  ", "3")).toEqual({ correct: false, empty: true });
  });
});

describe("checkArithmetic", () => {
  it("verifies numeric lines and identities", () => {
    expect(checkArithmetic("(-2x)(-3x) = 6x^2")).toBe("holds");
    expect(checkArithmetic("2 \\times 1^2 - 3 \\times 1 + 1 = 0")).toBe("holds");
    expect(checkArithmetic("2 + 2 = 5")).toBe("fails");
    expect(checkArithmetic("2x^2 - 5x + 3 = (2x-3)(x-1)")).toBe("holds");
    expect(checkArithmetic("x^2 - 45x + 324 = 0")).toBe("unknown");
    expect(checkArithmetic("\\frac{25}{2} = 12.5")).toBe("holds");
  });
});

describe("atomTable", () => {
  it("counts atoms and says whether an equation is balanced", () => {
    const t = atomTable("3Fe(s) + 4H2O(g) → Fe3O4(s) + 4H2(g) (1.10)");
    expect(t?.balanced).toBe(true);
    expect(t?.rows).toEqual([
      { element: "Fe", left: 3, right: 3 },
      { element: "H", left: 8, right: 8 },
      { element: "O", left: 4, right: 4 },
    ]);
    expect(atomTable("Fe + H2O → Fe3O4 + H2")?.balanced).toBe(false);
    expect(atomTable("CaO(s) + H2O(l) → Ca(OH)2(aq) + Heat")?.balanced).toBe(true);
    expect(atomTable("\\mathrm{2H_2 + O_2 \\rightarrow 2H_2O}")?.balanced).toBe(true);
    expect(atomTable("2FeSO4(s) --Heat--> Fe2O3(s) + SO2(g) + SO3(g)")?.balanced).toBe(true);
    expect(atomTable("CuO + H2 --Heat--> Cu + H2O")?.balanced).toBe(true);
  });
});
