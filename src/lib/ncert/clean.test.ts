import { describe, expect, it } from "vitest";
import { chapterTitle, ncertChapter } from "./clean";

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
