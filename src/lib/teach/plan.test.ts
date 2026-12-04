import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cleanPages, offlinePlan } from "./offline";
import { buildPlan, readPlan, savePlan, validatePlan } from "./plan";

const fixture = async (name: string) =>
  (await readFile(path.join(__dirname, "fixtures", name), "utf8")).split(/^=== PAGE \d+\n/m).filter(Boolean);

describe("offline extraction", () => {
  it("finds sections, examples with the book's steps, and exercises", async () => {
    const pages = await fixture("quadratic.txt");
    const plan = validatePlan(offlinePlan(pages, { bookId: "jemh1", lesson: 4 }), { bookId: "jemh1", lesson: 4, source: "offline" });
    const kinds = plan.units.map((u) => u.kind);
    expect(kinds).toContain("idea");
    expect(kinds).toContain("definition");
    const ex1 = plan.units.find((u) => u.title === "Example 1");
    expect(ex1?.question).toMatch(/John and Jivanti/);
    expect(ex1?.steps.some((s) => s.show.includes("x2 – 45x + 324 = 0"))).toBe(true);
    expect(plan.units.find((u) => u.title === "Example 2")?.steps.length).toBeGreaterThan(3);
    const ex = plan.units.filter((u) => u.kind === "exercise");
    expect(ex[0]?.title).toBe("Exercise 4.1, question 1");
    expect(ex[0]?.hints.length).toBeGreaterThan(0);
    expect(plan.units.every((u) => typeof u.page === "number" && u.page >= 39)).toBe(true);
  });

  it("finds activities and chemical equations once each", async () => {
    const pages = await fixture("reactions.txt");
    const plan = offlinePlan(pages, { bookId: "jesc1", lesson: 1 });
    expect(plan.units.filter((u) => u.title === "Activity 1.3")).toHaveLength(1);
    const eqs = plan.units.filter((u) => u.kind === "equation").map((u) => u.equation);
    expect(eqs).toContain("Zn + H2SO4 → ZnSO4 + H2");
    expect(new Set(eqs).size).toBe(eqs.length);
  });

  it("drops running heads and reprint lines", () => {
    const lines = cleanPages(["QUADRATIC EQUATIONS 39\nA line.\nMore text.Reprint 2026-27"]);
    expect(lines).toEqual([
      { text: "A line.", page: 39 },
      { text: "More text.", page: 39 },
    ]);
  });
});

describe("plan validation", () => {
  const good = {
    title: "Quadratic Equations",
    units: [
      {
        kind: "worked_example",
        title: "Example 3",
        say: ["We factorise."],
        question: "Find the roots of 2x^2 - 5x + 3 = 0.",
        steps: [
          { show: "2x^2 - 5x + 3 = 2x^2 - 2x - 3x + 3", say: "Split the middle term.", why: "-2x and -3x multiply to 6x^2." },
          { show: "2 + 2 = 5", say: "A bad line.", why: "" },
          { show: "x = \\frac{3}{2}", say: "Solve.", why: "", tryIt: { prompt: "What is x?", answer: "3/2", accept: ["1.5"] } },
        ],
        finalAnswer: "x = 3/2, 1",
      },
      { kind: "worked_example", title: "Broken", say: ["no steps"], question: "?" },
      { kind: "equation", title: "Water", say: ["Hydrogen burns."], equation: "2H2 + O2 → 2H2O" },
      { kind: "nonsense", title: "x", say: ["y"] },
    ],
  };

  it("keeps good units, drops broken ones and marks arithmetic by code", () => {
    const plan = validatePlan(good, { bookId: "jemh1", lesson: 4, source: "gemini" });
    expect(plan.units.map((u) => u.title)).toEqual(["Example 3", "Water"]);
    expect(plan.units[0].steps.map((s) => s.verified)).toEqual([true, false, undefined]);
  });

  it("throws when nothing usable is left", () => {
    expect(() => validatePlan({ units: [] }, { bookId: "b", lesson: 1, source: "gemini" })).toThrow();
  });

  it("builds with a fake Gemini, falls back offline when it fails, and caches", async () => {
    const pdf = Buffer.from("%PDF-fake");
    const ask = async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(good) }] } }] });
    const plan = await buildPlan("jemh1", 4, { pdf, ask, useGemini: true });
    expect(plan.source).toBe("gemini");

    const pages = await fixture("quadratic.txt");
    const failing = async () => {
      throw new Error("503");
    };
    const logs: string[] = [];
    const fallback = await buildPlan("jemh1", 4, { pdf, ask: failing, useGemini: true, pages: async () => pages, log: (m) => logs.push(m) });
    expect(fallback.source).toBe("offline");
    expect(logs[0]).toMatch(/Gemini failed/);

    const dir = await mkdtemp(path.join(tmpdir(), "teach-"));
    await savePlan(plan, dir);
    expect((await readPlan("jemh1", 4, dir))?.units.length).toBe(2);
    await expect(buildPlan("jemh1", 4, { pdf: null })).rejects.toThrow(/not downloaded/);
  });
});

describe("derivedTry", () => {
  it("builds a You-try answer from the step itself, by code", async () => {
    const { derivedTry } = await import("./plan");
    expect(derivedTry("x = \\frac{3}{2} \\quad \\text{or} \\quad x = 1")).toEqual({ prompt: "Find both values of x.", answer: "3/2, 1" });
    expect(derivedTry("x = \\frac{2}{3}, \\quad x = -\\frac{1}{2}")?.answer).toBe("2/3, -1/2");
    expect(derivedTry("(2x - 3)(x - 1) = 0")).toBeUndefined();
    expect(derivedTry("x = 2y")).toBeUndefined();
  });
});
