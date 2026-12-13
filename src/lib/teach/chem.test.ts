import { describe, expect, it } from "vitest";
import { chemEquationTex, chemTex } from "./chem";

describe("chemEquationTex", () => {
  it("formats a skeletal equation upright with tight subscripts", () => {
    expect(chemEquationTex("Fe + H2O -> Fe3O4 + H2")).toBe("\\mathrm{Fe + H_{2}O \\rightarrow Fe_{3}O_{4} + H_{2}}");
  });
  it("keeps coefficients, plus signs and the arrow in the same upright group", () => {
    expect(chemEquationTex("3Fe + 4H2O → Fe3O4 + 4H2")).toBe("\\mathrm{3Fe + 4H_{2}O \\rightarrow Fe_{3}O_{4} + 4H_{2}}");
  });
  it("reads the plan's LaTeX steps the same way as plain text", () => {
    const step = "3\\text{Fe} + 4\\text{H}_2\\text{O} \\rightarrow \\text{Fe}_3\\text{O}_4 + 4\\text{H}_2";
    expect(chemEquationTex(step)).toBe("\\mathrm{3Fe + 4H_{2}O \\rightarrow Fe_{3}O_{4} + 4H_{2}}");
  });
  it("leaves maths alone", () => {
    for (const s of ["x^2 - 4x + 5 = 2x - 3", "x = \\frac{3}{2}", "A + B -> C", "\\text{Product } = (x - 5)(40 - x)"]) expect(chemEquationTex(s)).toBeNull();
  });
  it("chemTex writes conditions over the arrow", () => {
    expect(chemTex("CaCO3 --heat--> CaO + CO2")).toBe("\\mathrm{CaCO_{3} \\xrightarrow{\\text{heat}} CaO + CO_{2}}");
  });
});

describe("word equations", () => {
  it("renders words as text and keeps + and the arrow as symbols", () => {
    expect(chemTex("Magnesium + Oxygen → Magnesium oxide")).toBe("\\text{Magnesium} + \\text{Oxygen} \\rightarrow \\text{Magnesium oxide}");
  });

  it("still renders formulas, including arrow conditions, as chemistry", () => {
    expect(chemTex("2Mg + O2 → 2MgO")).toBe("\\mathrm{2Mg + O_{2} \\rightarrow 2MgO}");
    expect(chemTex("CaCO3 --heat--> CaO + CO2")).toContain("\\xrightarrow{\\text{heat}}");
    expect(chemTex("CaO(s) + H2O(l) → Ca(OH)2(aq) + Heat")).toContain("H_{2}O");
    expect(chemTex("Na + Cl2 → NaCl")).toContain("\\mathrm{");
  });
});
