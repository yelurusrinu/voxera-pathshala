import { describe, expect, it } from "vitest";
import { BOARD_HEAD, BOARD_LINE, PAGE_MIN, chooseBoardLayout, chromeFor, collapseSidebarFor, compactHeaderSlots, layoutIssues, showSidebar, stageMinHeight, TEXT_MIN_LINES, TEXT_MIN_SCALE, textPageFit } from "./boardLayout";
import { paginate } from "@/lib/book/paginate";

const dockAndBars = 190;
const stage = (w: number, h: number) => ({ width: w, height: h - dockAndBars });

describe("chooseBoardLayout", () => {
  it.each([
    [360, 640, "column", 40, true],
    [375, 812, "column", 40, true],
    [414, 896, "column", 40, true],
    [812, 375, "row", 50, true],
    [768, 1024, "column", 45, false],
    [1024, 768, "row", 55, false],
    [1280, 800, "row", 55, false],
    [1440, 900, "row", 55, false],
  ])("%ix%i -> %s, page %i%%, compact %s", (w, h, direction, pagePct, compact) => {
    expect(chooseBoardLayout(stage(w, h))).toEqual({ direction, pagePct, compact });
  });

  it("uses the real stage, so a squeezed 1024 stage with a sidebar splits 50/50", () => {
    expect(chooseBoardLayout({ width: 760, height: 600 })).toEqual({ direction: "row", pagePct: 50, compact: false });
  });

  it("gives the board at least 4 lines of room on a 375x812 phone", () => {
    const s = stage(375, 812);
    const board = s.height * (1 - chooseBoardLayout(s).pagePct / 100);
    expect(board - 56).toBeGreaterThanOrEqual(4 * 48);
  });

  it("gives a phone board at least 85% of the stage on request", () => {
    expect(chooseBoardLayout({ width: 375, height: 600 }, true).pagePct).toBe(15);
    expect(chooseBoardLayout({ width: 360, height: 500 }, true).pagePct).toBe(15);
  });
});

describe("collapseSidebarFor", () => {
  it("collapses only between 1024 and 1439", () => {
    expect([1023, 1024, 1439, 1440].map(collapseSidebarFor)).toEqual([false, true, true, false]);
  });
});

describe("chromeFor", () => {
  it.each([
    [812, 375, true, true],
    [568, 320, true, true],
    [360, 640, true, true],
    [375, 812, true, true],
    [768, 1024, false, false],
    [1024, 768, false, false],
    [1440, 900, false, false],
  ])("%ix%i with a board: compact %s, page bar hidden %s", (w, h, compact, hideBar) => {
    expect(chromeFor({ width: w, height: h }, true)).toEqual({ compactHeader: compact, hidePageBar: hideBar, compactDock: compact, chips: !compact });
  });
  it("shrinks short screens without a board too, and keeps tall phones full", () => {
    expect(chromeFor({ width: 812, height: 375 }, false)).toEqual({ compactHeader: true, hidePageBar: false, compactDock: true, chips: false });
    expect(chromeFor({ width: 360, height: 640 }, false).compactHeader).toBe(false);
  });
});

const SIZES = [[360, 640], [375, 812], [414, 896], [812, 375], [568, 320], [768, 1024], [1024, 768], [1280, 800], [1440, 900]] as const;
const HEAD = 52, HEAD_COMPACT = 48, LESSON_BAR = 60, DOCK = 68, DOCK_COMPACT = 60, CHIPS = 52, CARD = 112;

function stageFor(w: number, h: number, boardOpen: boolean, loading: boolean) {
  const c = chromeFor({ width: w, height: h }, boardOpen);
  const bars = c.compactHeader ? HEAD_COMPACT : HEAD + LESSON_BAR;
  const dock = c.compactDock ? DOCK_COMPACT : DOCK + (c.chips ? CHIPS : 0) + (loading ? CARD : 0);
  return { width: w >= 1280 ? w - 304 : w, height: h - bars - dock };
}

describe("reader stage at every size (a compact dock shows doubt status inside its one row)", () => {
  it.each(SIZES.flatMap(([w, h]) => [[w, h, false, false], [w, h, false, true], [w, h, true, false], [w, h, true, true]]))(
    "%ix%i board %s loading %s keeps the page and board usable",
    (w, h, boardOpen, loading) => {
      const s = stageFor(w, h, boardOpen, loading);
      expect(s.height).toBeGreaterThanOrEqual(PAGE_MIN);
      if (!boardOpen) return;
      const l = chooseBoardLayout(s);
      const page = l.direction === "column" ? (s.height * l.pagePct) / 100 : s.height;
      const board = l.direction === "column" ? s.height - page : s.height;
      expect(page).toBeGreaterThanOrEqual(PAGE_MIN);
      expect(board - BOARD_HEAD).toBeGreaterThanOrEqual(3 * BOARD_LINE);
    },
  );

  it("keeps the column page minimum unless a phone board is made bigger on purpose", () => {
    expect((420 * chooseBoardLayout({ width: 360, height: 420 }).pagePct) / 100).toBeGreaterThanOrEqual(PAGE_MIN);
    expect((800 * chooseBoardLayout({ width: 700, height: 800 }, true).pagePct) / 100).toBeGreaterThanOrEqual(PAGE_MIN);
  });

  it("asks the stage to keep room for page and board in a column", () => {
    expect(stageMinHeight(false, "row")).toBe(PAGE_MIN);
    expect(stageMinHeight(true, "column")).toBe(PAGE_MIN + BOARD_HEAD + 3 * BOARD_LINE);
  });
});

describe("showSidebar", () => {
  it("hides the 1024-1439 sidebar while a board, chat or Teach me is open", () => {
    const none = { boardOpen: false, chatOpen: false, teachOpen: false };
    expect(showSidebar(1024, none)).toBe(true);
    expect(showSidebar(1024, { ...none, boardOpen: true })).toBe(false);
    expect(showSidebar(1100, { ...none, chatOpen: true })).toBe(false);
    expect(showSidebar(1280, { ...none, boardOpen: true })).toBe(false);
    expect(showSidebar(1440, { ...none, boardOpen: true, chatOpen: true })).toBe(true);
  });
});

describe("compactHeaderSlots", () => {
  it("keeps Teach me in the row from 520px and the title from 600px", () => {
    expect([390, 568, 844].map(compactHeaderSlots)).toEqual([
      { teachInRow: false, title: false },
      { teachInRow: true, title: false },
      { teachInRow: true, title: true },
    ]);
  });
});

describe("textPageFit", () => {
  it.each([120, 180, 234, 300, 480, 700])("fits whole lines into a %ipx page", (room) => {
    const { lines, scale } = textPageFit({ room, lineHeight: 32, scale: 1 });
    expect(lines).toBeGreaterThanOrEqual(TEXT_MIN_LINES);
    if (scale > TEXT_MIN_SCALE) expect(lines * 32 * scale).toBeLessThanOrEqual(room);
  });
  it("keeps the reader's size when the page is tall enough", () => {
    expect(textPageFit({ room: 640, lineHeight: 32, scale: 1 })).toEqual({ lines: 20, scale: 1 });
  });
  it("drops lines when the page measured taller than planned", () => {
    expect(textPageFit({ room: 640, lineHeight: 32, scale: 1, trim: 2 }).lines).toBe(18);
  });
  it("only shrinks, never grows, as the trim rises", () => {
    const sizes = [0, 1, 2, 3, 4].map((trim) => textPageFit({ room: 300, lineHeight: 32, scale: 1, trim }));
    for (let i = 1; i < sizes.length; i++) expect(sizes[i].lines * sizes[i].scale).toBeLessThanOrEqual(sizes[i - 1].lines * sizes[i - 1].scale);
  });
});

describe("paginate continuity", () => {
  const words = (n: number, seed: number) => Array.from({ length: n }, (_, i) => ["iron", "tawa", "pan", "nail", "oxygen", "reaction", "a", "magnesium", "ribbon", "burns"][(i * 7 + seed) % 10]).join(" ");
  const chunks = Array.from({ length: 6 }, (_, i) => ({ chapterIndex: i < 3 ? 0 : 1, text: [words(40 + i * 30, i), words(120, i + 3), `Line one\nLine two ${words(30, i)}\nLine three`].join("\n\n") }));
  const book = {
    chapters: [
      { index: 0, title: "One", firstChunk: 0, lastChunk: 2 },
      { index: 1, title: "Two", firstChunk: 3, lastChunk: 5 },
    ],
    chunks,
  } as unknown as Parameters<typeof paginate>[0];

  it.each([[20, 9], [35, 9], [58, 20], [80, 30]])("at %i chars x %i lines each page starts exactly where the last one ended", (charsPerLine, lines) => {
    const items = paginate(book, { charsPerLine, lines }).flatMap((p) => p.items);
    chunks.forEach((chunk, c) => {
      const mine = items.filter((it) => it.chunk === c);
      let at = 0;
      for (const it of mine) {
        const gap = chunk.text.slice(at, it.offset);
        expect(gap).toMatch(/^\s*$/);
        expect(chunk.text.slice(it.offset, it.offset + it.text.length)).toBe(it.text);
        at = it.offset + it.text.length;
      }
      expect(at).toBe(chunk.text.length);
    });
  });

  it("uses the same floor as textPageFit", () => {
    expect(paginate(book, { charsPerLine: 40, lines: 1 })).toEqual(paginate(book, { charsPerLine: 40, lines: TEXT_MIN_LINES }));
    expect(paginate(book, { charsPerLine: 40, lines: TEXT_MIN_LINES + 1 })).not.toEqual(paginate(book, { charsPerLine: 40, lines: TEXT_MIN_LINES }));
  });
});

describe("layoutIssues", () => {
  it("reports horizontal overflow and a squeezed page", () => {
    expect(layoutIssues({ viewport: 812, docWidth: 812, rootWidth: 812, stage: 200 })).toEqual([]);
    expect(layoutIssues({ viewport: 812, docWidth: 834, rootWidth: 812, stage: 0 })).toHaveLength(2);
    expect(layoutIssues({ viewport: 1280, docWidth: 1280, rootWidth: 980, rootClient: 976, stage: 300 })).toHaveLength(1);
  });
});
