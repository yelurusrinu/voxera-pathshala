import { describe, expect, it } from "vitest";
import { chapterTitle, ncertChapter, splitItems } from "./clean";

const body = (n: number) =>
  `Para ${n} explains how plants use sunlight to make their food in the leaves.\nIt ends with a full stop.`;

const pages = [
  [
    "Chemical Reactions",
    "and Equations",
    "1CHAPTER",
    "Consider the following situations of daily life.",
    "n milk is left at room temperature during summers.",
    "Activity 1.1Activity 1.1Activity 1.1Activity 1.1",
    "Burn the ribbon and watch.",
    "Martin H. FischerReprint 2025-26",
  ].join("\n"),
  ...[2, 3, 4, 5].map((p) => [`Science${p}`, body(p), "Reprint 2025-26"].join("\n")),
];

describe("ncertChapter", () => {
  const chapter = ncertChapter(pages, "Chapter 1");
  const text = chapter.paragraphs.join("\n");

  it("takes the title from the lines before the chapter mark", () => {
    expect(chapter.title).toBe("Chemical Reactions and Equations");
    expect(text).not.toContain("and Equations");
    expect(text).not.toContain("CHAPTER");
  });

  it("drops running headers, reprint stamps, bullet glyphs and stuttered labels", () => {
    expect(text).not.toMatch(/Science\d/);
    expect(text).not.toContain("Reprint");
    expect(text).toContain("milk is left");
    expect(text).not.toMatch(/^n milk/m);
    expect(text.match(/Activity 1\.1/g)).toHaveLength(1);
    expect(text).toContain("Para 4 explains");
  });
});

describe("chapterTitle", () => {
  it("falls back when the first page has no usable title", () => {
    expect(chapterTitle([], "Chapter 3")).toBe("Chapter 3");
    expect(chapterTitle(["x".repeat(200)], "Chapter 3")).toBe("Chapter 3");
  });

  it("reads Hindi chapter marks", () => {
    expect(chapterTitle(["रासायनिक अभिक्रियाएँ एवं समीकरण", "अध्याय 1", "text"], "Chapter 1")).toBe("रासायनिक अभिक्रियाएँ एवं समीकरण");
  });
});

describe("splitItems", () => {
  it("splits run-together exercise questions", () => {
    const text =
      "10. What happens when copper is heated? Write the equation. 11. Why are food cans coated with tin? (a) Name the metal. (b) Write the reaction. 12. Balance Fe + H2O → Fe3O4 + H2(g) 13. What is a redox reaction?";
    expect(splitItems(text)).toEqual([
      "10. What happens when copper is heated? Write the equation.",
      "11. Why are food cans coated with tin?",
      "(a) Name the metal.",
      "(b) Write the reaction.",
      "12. Balance Fe + H2O → Fe3O4 + H2(g)",
      "13. What is a redox reaction?",
    ]);
  });

  it("splits after a closing bracket and a roman item", () => {
    expect(splitItems("Fe(s) + H2O(g) 9. What does one mean by exothermic? (i) Define it. (ii) Give an example.")).toEqual([
      "Fe(s) + H2O(g)",
      "9. What does one mean by exothermic?",
      "(i) Define it.",
      "(ii) Give an example.",
    ]);
  });

  it("leaves decimals, section numbers, equation numbers and figure labels alone", () => {
    for (const text of [
      "The value is 2.5 g. Then 3.5 g is added.",
      "Section 1.2 shows the setup. See Section 4.3 for details.",
      "Energy is conserved, as in Eq. (1.1) and (1.2) above.",
      "The set-up is drawn in Fig. 1. The flask is heated slowly.",
      "Take x (a) small and y (b) large.",
    ]) {
      expect(splitItems(text)).toEqual([text]);
    }
  });

  it("splits Hindi numbering", () => {
    expect(splitItems("अभिक्रिया का समीकरण लिखिए। 9. ऊष्माक्षेपी अभिक्रिया से आप क्या समझते हैं? 10. श्वसन को ऊष्माक्षेपी क्यों कहते हैं? ११. क्या होता है?")).toEqual([
      "अभिक्रिया का समीकरण लिखिए।",
      "9. ऊष्माक्षेपी अभिक्रिया से आप क्या समझते हैं?",
      "10. श्वसन को ऊष्माक्षेपी क्यों कहते हैं?",
      "११. क्या होता है?",
    ]);
  });

  it("is applied to chapter paragraphs", () => {
    const ch = ncertChapter(
      [["Title", "CHAPTER", "Intro text ends here. 1. What is a reaction? 2. Why balance equations?"].join("\n"), "x\ny", "x\ny", "x\ny"],
      "T",
    );
    expect(ch.paragraphs.some((p) => p.startsWith("2. Why"))).toBe(true);
  });
});
