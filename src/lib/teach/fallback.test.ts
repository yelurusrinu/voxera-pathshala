import { describe, expect, it } from "vitest";
import { offlineBookLines, offlineMathBoard } from "./fallback";
import { explain } from "./explain";

const meta = { bookId: "ncert-jemh1", chapter: 4 };
const texts = (q: string) => offlineMathBoard(q, meta)?.lines.map((l) => l.text ?? "") ?? null;

describe("offline maths board", () => {
  it("solves a quadratic and checks both roots", () => {
    const lines = texts("Solve x^2 - 5x + 6 = 0")!;
    expect(lines.join("\n")).toContain("a = 1, b = -5, c = 6");
    expect(lines.join("\n")).toContain("= 3 or 2");
    expect(lines.filter((l) => l.endsWith("✓"))).toHaveLength(2);
  });

  it("handles x², a variable on both sides and a linear equation", () => {
    expect(texts("find x if 2x² = 8")!.join("\n")).toContain("= 2 or -2");
    expect(texts("3x + 5 = 20")!.join("\n")).toContain("x = 5");
  });

  it("says when there are no real roots", () => {
    expect(texts("x^2 + 1 = 0")!.join("\n")).toContain("no real roots");
  });

  it("leaves questions it cannot solve alone", () => {
    expect(texts("Why is rusting a chemical change?")).toBeNull();
    expect(texts("x^3 = 8")).toBeNull();
    expect(texts("x + y = 3")).toBeNull();
  });
});

describe("offline book lines", () => {
  const lesson =
    "Rusting of iron is a slow chemical change. Iron reacts with oxygen and moisture in the air to form rust. Rust is hydrated iron oxide. Milk turns into curd. Painting stops rusting by keeping air and water away from iron.";

  it("picks the chapter sentences that match the doubt", () => {
    const lines = offlineBookLines("Why is rusting a chemical change?", lesson);
    expect(lines[0]).toBe("Rusting of iron is a slow chemical change.");
    expect(lines).not.toContain("Milk turns into curd.");
  });

  it("returns nothing when the chapter does not cover it", () => {
    expect(offlineBookLines("What is photosynthesis?", lesson)).toEqual([]);
  });
});

describe("explain with every model down", () => {
  const down = async () => {
    throw new Error("503 unavailable");
  };
  const base = { bookId: "ncert-jesc1", chapter: 1, mode: "lesson" as const, context: "" };

  it("solves maths on the board", async () => {
    const out = await explain({ ...base, question: "Solve x^2 - 5x + 6 = 0" }, { gemini: down, models: ["m"], retryMs: 0, log: () => {} });
    expect(out.fallback).toBe(true);
    expect(out.board?.title).toBe("Solving the equation");
  });

  it("shows what the book says", async () => {
    const out = await explain(
      { ...base, question: "Why does iron rust?" },
      { gemini: down, models: ["m"], retryMs: 0, log: () => {}, lesson: "Iron rusts when it reacts with oxygen and water in moist air. Plants make food by photosynthesis." },
    );
    expect(out.board?.title).toBe("What your book says");
    expect(out.board?.lines[0].text).toContain("Iron rusts");
  });
});
