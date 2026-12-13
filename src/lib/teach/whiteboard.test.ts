import { describe, expect, it } from "vitest";
import type { TeachPlan } from "./types";
import { balanceEquation } from "./chem";
import { answerPoints, boardToolResult, captionBoard, withAnswerPoints, checkLine, equationInQuestion, keyPoints, offlineChemBoard, equationsIn, normaliseBoard, pageBoard, planBoard, revealDelayMs, revealedBy } from "./whiteboard";

const meta = { source: "tutor" as const, bookId: "ncert-jemh1", chapter: 4 };

describe("normaliseBoard", () => {
  it("keeps good lines, marks checks and caps text", () => {
    const n = normaliseBoard(
      {
        title: "  Example 3 ",
        lines: [
          { kind: "label", text: "Solve 2x + 3 = 11", say: "Let us solve two x plus three equals eleven" },
          { kind: "math", tex: "2x = 11 - 3 = 8", say: "Take three to the other side" },
          { kind: "math", tex: "x = 4", say: "So x is four", why: "Divide both sides by two" },
          { kind: "chem", chem: "3Fe + 4H2O -> Fe3O4 + 4H2", say: "Iron and steam" },
        ],
      },
      meta,
    );
    expect(n.dropped).toEqual([]);
    expect(n.board?.title).toBe("Example 3");
    expect(n.board?.lines.map((l) => l.check?.status)).toEqual(["unchecked", "verified", "unchecked", "verified"]);
    expect(n.board?.lines.map((l) => l.id)).toEqual(["l1", "l2", "l3", "l4"]);
    expect(n.board?.lines[2].why).toBe("Divide both sides by two");
  });

  it("drops a wrong sum and an unbalanced equation and tells the tutor", () => {
    const n = normaliseBoard(
      {
        title: "Oops",
        lines: [
          { kind: "math", tex: "7 \\times 8 = 54", say: "seven eights" },
          { kind: "chem", chem: "Fe + H2O -> Fe3O4 + H2", say: "iron" },
          { kind: "text", text: "Area = 6 \\times 4 = 24", say: "area" },
        ],
      },
      meta,
    );
    expect(n.board?.lines).toHaveLength(1);
    expect(n.board?.lines[0].check?.status).toBe("verified");
    expect(n.dropped.map((d) => d.line)).toEqual([1, 2]);
    expect(n.dropped[1].reason).toMatch(/Not balanced: Fe/);
    const result = boardToolResult(n);
    expect(result.shown).toBe(1);
    expect(String(result.note)).toMatch(/slip/);
  });

  it("returns an error when nothing is usable", () => {
    expect(normaliseBoard({ lines: [] }, meta).error).toBeTruthy();
    const n = normaliseBoard({ lines: [{ kind: "math", tex: "2 + 2 = 5" }, { kind: "text" }] }, meta);
    expect(n.board).toBeNull();
    expect(boardToolResult(n).error).toBeTruthy();
  });

  it("guesses a missing kind, caps lines at 12 and keeps a valid tryIt", () => {
    const lines = Array.from({ length: 20 }, (_, i) => ({ tex: `x_${i}`, say: "x" }));
    const n = normaliseBoard({ lines, tryIt: { lineIndex: 1, prompt: "Your turn", answer: "4", accept: ["x=4", 5] } }, meta);
    expect(n.board?.lines).toHaveLength(12);
    expect(n.board?.lines[0].kind).toBe("math");
    expect(n.board?.tryIt).toEqual({ lineIndex: 1, prompt: "Your turn", answer: "4", accept: ["x=4"] });
    expect(normaliseBoard({ lines, tryIt: { lineIndex: 40, prompt: "p", answer: "a" } }, meta).board?.tryIt).toBeUndefined();
  });
});

describe("checkLine", () => {
  it("checks arithmetic in text lines and leaves words alone", () => {
    expect(checkLine({ id: "a", kind: "text", text: "Total = 12 + 30 = 42" }).status).toBe("verified");
    expect(checkLine({ id: "a", kind: "text", text: "Iron rusts in moist air" }).status).toBe("unchecked");
    expect(checkLine({ id: "a", kind: "chem", chem: "2H2 + O2 -> 2H2O" }).status).toBe("verified");
    expect(checkLine({ id: "a", kind: "chem", chem: "Fe + H2O -> Fe3O4 + H2", say: "First the unbalanced equation" }).status).toBe("unchecked");
    expect(checkLine({ id: "k", kind: "chem", chem: "Mg + O2 -> MgO", say: "ಇದು ಅಸಮತೋಲಿತ ಸಮೀಕರಣ" }).status).toBe("unchecked");
    expect(checkLine({ id: "a", kind: "chem", chem: "Fe + H2O -> Fe3O4 + H2", say: "Iron and steam" }).status).toBe("wrong");
  });
});

describe("revealedBy", () => {
  const lines = [{ say: "Let us write the equation for rusting" }, { say: "Three iron atoms on the left" }, { say: "" }, { say: "Now count the oxygen atoms" }];
  it("reveals lines as captions reach their say text, in order", () => {
    expect(revealedBy("", lines, 0)).toBe(0);
    expect(revealedBy("Okay, let us write the equation for rusting.", lines, 0)).toBe(1);
    expect(revealedBy("let us write the equation for rusting. See, three iron atoms are on the left", lines, 1)).toBe(3);
    expect(revealedBy("let us write the equation for rusting. three iron atoms on left. now we count oxygen atoms", lines, 0)).toBe(4);
  });
  it("never goes backwards and ignores later lines said first", () => {
    expect(revealedBy("count the oxygen atoms", lines, 0)).toBe(0);
    expect(revealedBy("hello", lines, 1)).toBe(1);
    expect(revealedBy("hello", lines, 2)).toBe(3);
  });
  it("times the fallback at about 2.5 words a second", () => {
    expect(revealDelayMs("one two three four five")).toBe(2600);
    expect(revealDelayMs("")).toBe(1500);
    expect(revealDelayMs("w ".repeat(100))).toBe(9000);
  });
});

describe("caption key points", () => {
  it("splits an explanation into short key points", () => {
    const cap = "So, rusting needs both air and water. Iron alone in dry air does not rust at all, even after many many days of waiting around. Do you see? Oil stops water from reaching the iron.";
    expect(keyPoints(cap)).toEqual(["Rusting needs both air and water", "Iron alone in dry air does not rust at all, even after many many days of waiting around", "Oil stops water from reaching the iron"]);
    expect(keyPoints(`${"word ".repeat(40)}end. Short but complete sentence here.`)).toEqual(["Short but complete sentence here"]);
    expect(keyPoints("Hi there")).toEqual([]);
    const b = captionBoard(cap, { bookId: "b", chapter: 1 });
    expect(b?.lines).toHaveLength(3);
    expect(revealedBy("So, rusting needs both air and water.", b!.lines, 0)).toBe(1);
  });
  it("drops a wrong sum said in an explanation", () => {
    expect(captionBoard("We know that 7 + 8 = 16 in this sum.", { bookId: "b", chapter: 1 })).toBeNull();
  });
});

describe("page and plan boards", () => {
  it("finds equations and reactions in a passage", () => {
    const lines = equationsIn("Iron reacts with steam: 3Fe(s) + 4H2O(g) → Fe3O4(s) + 4H2(g). The area is 6 × 4 = 24 square cm.");
    expect(lines.map((l) => l.kind)).toEqual(["chem", "math"]);
    expect(pageBoard("A plain sentence with no maths.", { bookId: "b", chapter: 1 })).toBeNull();
    const b = pageBoard("We get 2 + 3 = 6 here.", { bookId: "b", chapter: 1 });
    expect(b).toBeNull();
  });
  it("builds a board from the matching worked example", () => {
    const plan = {
      bookId: "jemh1",
      lesson: 4,
      title: "Quadratic",
      source: "gemini",
      createdAt: 0,
      units: [
        { kind: "idea", title: "Idea", say: ["x"], show: [], known: [], steps: [], hints: [], solution: [] },
        {
          kind: "worked_example",
          title: "Example 3",
          say: [],
          show: [],
          known: [],
          question: "Solve x^2 - 4 = 0",
          steps: [
            { show: "x^2 = 4", say: "Move four across", why: "" },
            { show: "x = 2 \\text{ or } x = -2", say: "Take the root", why: "", tryIt: { prompt: "Find x", answer: "2, -2" } },
          ],
          finalAnswer: "x = 2 or x = -2",
          hints: [],
          solution: [],
        },
      ],
    } as unknown as TeachPlan;
    const b = planBoard(plan, "Example 3 : Solve the equation", { bookId: "ncert-jemh1", chapter: 4 });
    expect(b?.source).toBe("plan");
    expect(b?.lines[0].kind).toBe("label");
    expect(b?.tryIt?.lineIndex).toBe(2);
    expect(planBoard(plan, "Example 9", { bookId: "ncert-jemh1", chapter: 4 })).toBeNull();
  });
});

describe("withAnswerPoints", () => {
  it("puts the answer's key points first and shifts tryIt", () => {
    const b = normaliseBoard({ lines: [{ kind: "chem", chem: "2H2 + O2 -> 2H2O", say: "water" }], tryIt: { lineIndex: 0, prompt: "p", answer: "a" } }, meta).board!;
    const out = withAnswerPoints(b, "Rusting makes a new substance called iron oxide. It cannot be undone easily. We know 2 + 2 = 5 here.");
    expect(out.lines.map((l) => l.kind)).toEqual(["text", "text", "chem"]);
    expect(out.tryIt?.lineIndex).toBe(2);
    expect(out.lines.some((l) => /…|\.\.\./.test(l.text ?? ""))).toBe(false);
  });
});

describe("answerPoints", () => {
  it("picks the most useful whole sentences in their order and never cuts one", () => {
    const answer = "Good question. A chemical change makes a new substance, so rusting is one. Iron reacts with oxygen and water to form iron oxide. You cannot get the iron back easily. " + `This sentence is far too long to fit on a board line because it keeps going ${"and on ".repeat(15)}forever.`;
    expect(answerPoints(answer)).toEqual(["A chemical change makes a new substance, so rusting is one", "Iron reacts with oxygen and water to form iron oxide", "You cannot get the iron back easily"]);
  });
});

describe("offline chemistry", () => {
  it("finds the equation in a typed question", () => {
    expect(equationInQuestion("How do we balance Fe + H2O to make Fe3O4 + H2?")).toBe("Fe + H2O -> Fe3O4 + H2");
    expect(equationInQuestion("balance H2 + O2 → H2O please")).toBe("H2 + O2 -> H2O");
    expect(equationInQuestion("What is rusting?")).toBeNull();
  });
  it("balances by code and verifies it", () => {
    expect(balanceEquation("Fe + H2O -> Fe3O4 + H2")).toBe("3Fe + 4H2O -> Fe3O4 + 4H2");
    expect(balanceEquation("H2 + O2 -> H2O")).toBe("2H2 + O2 -> 2H2O");
    expect(balanceEquation("Fe -> Cu")).toBeNull();
  });
  it("builds the board without sources, and says when it is already balanced", () => {
    const b = offlineChemBoard("balance H2 + O2 -> H2O", [], { bookId: "b", chapter: 1 });
    expect(b?.lines.map((l) => l.chem).filter(Boolean)).toEqual(["H2 + O2 -> H2O", "2H2 + O2 -> 2H2O"]);
    expect(offlineChemBoard("is 2H2 + O2 -> 2H2O right?", [], { bookId: "b", chapter: 1 })?.lines).toHaveLength(2);
  });
});

describe("chem lines written with words for the arrow", () => {
  it("turns arrow or gives into -> so the equation renders and is checked", () => {
    const n = normaliseBoard({ title: "Burning magnesium", lines: [{ kind: "chem", chem: "2Mg + O2 arrow 2MgO", say: "Two magnesium and oxygen give two magnesium oxide." }] }, { source: "tutor", bookId: "ncert-jesc1", chapter: 0 });
    expect(n.board?.lines[0].chem).toBe("2Mg + O2 -> 2MgO");
  });
});

describe("step-by-step balancing", () => {
  it("keeps half-balanced steps that lead to a balanced final equation", () => {
    const n = normaliseBoard(
      {
        title: "Iron and steam",
        lines: [
          { kind: "chem", chem: "Fe + H2O -> Fe3O4 + H2", say: "Start here." },
          { kind: "chem", chem: "3Fe + H2O -> Fe3O4 + H2", say: "Three iron on the left." },
          { kind: "chem", chem: "3Fe + 4H2O -> Fe3O4 + H2", say: "Four water for the oxygen." },
          { kind: "chem", chem: "3Fe + 4H2O -> Fe3O4 + 4H2", say: "Four hydrogen molecules." },
        ],
      },
      { source: "tutor", bookId: "ncert-jesc1", chapter: 0 },
    );
    expect(n.dropped).toEqual([]);
    expect(n.board?.lines.map((l) => l.check?.status)).toEqual(["unchecked", "unchecked", "unchecked", "verified"]);
  });
  it("removes a wrong equation of a different reaction even before a balanced one", () => {
    const n = normaliseBoard(
      { lines: [{ kind: "chem", chem: "Fe + O2 -> Fe2O3", say: "Rusting." }, { kind: "chem", chem: "3Fe + 4H2O -> Fe3O4 + 4H2", say: "Iron." }] },
      { source: "tutor", bookId: "b", chapter: 0 },
    );
    expect(n.dropped.length).toBe(1);
  });
  it("still removes an unbalanced final equation", () => {
    const n = normaliseBoard({ lines: [{ kind: "chem", chem: "Fe + H2O -> Fe3O4 + H2", say: "Done." }] }, { source: "tutor", bookId: "b", chapter: 0 });
    expect(n.dropped.length).toBe(1);
  });
});

describe("atom count tables", () => {
  it("keeps a table sent with kind text", () => {
    const n = normaliseBoard(
      { lines: [{ kind: "text", say: "Count the atoms.", table: { head: ["Element", "LHS", "RHS"], rows: [["Fe", "1", "3"], ["O", "1", "4"]] } }] },
      { source: "tutor", bookId: "b", chapter: 0 },
    );
    expect(n.board?.lines[0].kind).toBe("table");
    expect(n.board?.lines[0].table?.rows.length).toBe(2);
  });
  it("keeps numbers and tables without a head", () => {
    const n = normaliseBoard({ lines: [{ kind: "table", say: "Atoms.", table: { rows: [["Fe", 1, 3]] } }] }, { source: "tutor", bookId: "b", chapter: 0 });
    expect(n.board?.lines[0].table?.rows[0]).toEqual(["Fe", "1", "3"]);
  });
});
