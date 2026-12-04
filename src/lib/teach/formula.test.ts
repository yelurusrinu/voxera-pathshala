import { describe, expect, it } from "vitest";
import { formulaParts } from "./formula";

const subs = (s: string) => formulaParts(s).filter((p) => p.sub).map((p) => p.text);
const joined = (s: string) => formulaParts(s).map((p) => p.text).join("");

describe("formulaParts", () => {
  it("subscripts common formulas", () => {
    expect(subs("Water is H2O and rust is Fe3O4.")).toEqual(["2", "3", "4"]);
    expect(subs("Burn it to give CO2 and H2SO4")).toEqual(["2", "2", "4"]);
    expect(subs("Ca(OH)2 and NaCl and O2")).toEqual(["2", "2"]);
    expect(subs("2H2 + O2 -> 2H2O")).toEqual(["2", "2", "2"]);
  });
  it("leaves words, maths and plain symbols alone", () => {
    for (const s of ["Find x2 + 3x", "Class X2", "Q1 and P2", "NaCl", "The A4 page", "Exercise 4.2", "x^2 and 2x", "Mg ribbon", "BAD2"]) {
      expect(subs(s)).toEqual([]);
    }
  });
  it("never changes the characters", () => {
    for (const s of ["H2O, CO2; (Fe2O3)", "Ca(OH)2 reacts", "no formula here"]) expect(joined(s)).toBe(s);
  });
});
