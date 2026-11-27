import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { attachMeanings, chunkVerses, verseKey, type MeaningFile } from "./meanings";
import { isVerseParagraph, parseBook } from "./parse";
import { buildIndex } from "./search";
import { readPassage, type ReadingState } from "./tools";

const meta = { id: "t", title: "t", author: "a", source: "test", language: "Telugu" };
const POEM = "కం. ధనము గోలువడినఁ దన యాలుబిడ్డలు\nనష్టమైన నెంతకష్టమైన";
const PROSE = "పాండవులు ప్రయాణము చేసిరి.";
const MEANING = "డబ్బు పోయినా మాట తప్పకూడదు.";
const state: ReadingState = { position: 0, lastBlockSize: 0, furthestRead: -1, spoilerGuard: false, resumeOffset: null };

describe("verse meanings", () => {
  it("keys verses by their Telugu letters only, so spacing, digits and footnote marks do not matter", () => {
    expect(verseKey(POEM)).toBe(verseKey(`  ${POEM.replace("\n", " \n ")} [2]`));
    expect(verseKey(POEM)).not.toBe(verseKey(PROSE));
  });

  it("matches the Python key for a known verse", () => {
    expect(verseKey("కం. అమ్మ\nనాన్న")).toBe("9d48d4074d933794");
  });

  it("gives offsets into chunk.text for each verse paragraph that has a meaning", () => {
    const text = `${PROSE}\n\n${POEM}\n\n${PROSE}`;
    const verses = chunkVerses(text, { [verseKey(POEM)]: { meaning: MEANING } });
    expect(verses).toHaveLength(1);
    expect(text.slice(verses[0].start, verses[0].end)).toBe(POEM);
    expect(verses[0].meaning).toBe(MEANING);
    expect(chunkVerses(text, { [verseKey(PROSE)]: { meaning: "x" } })).toEqual([]);
  });

  it("attaches meanings to parsed chunks and leaves chunks without verse untouched", () => {
    const book = parseBook(`# అ\n\n${PROSE}\n\n${POEM}\n\n# ఆ\n\n${PROSE}`, meta, { markers: true, verse: true });
    const out = attachMeanings(book, { [verseKey(POEM)]: { meaning: MEANING } });
    const [v] = out.chunks[0].verses ?? [];
    expect(out.chunks[0].text.slice(v.start, v.end)).toBe(POEM);
    expect(out.chunks[1]).toBe(book.chunks[1]);
    expect("verses" in out.chunks[1]).toBe(false);
  });

  it("puts the meanings in read_passage and tells the model to keep reading as prose", () => {
    const book = attachMeanings(parseBook(`# అ\n\n${PROSE}\n\n${POEM}`, meta, { markers: true, verse: true }), {
      [verseKey(POEM)]: { meaning: MEANING },
    });
    const deps = { book, index: buildIndex(book.chunks) };
    const out = readPassage(deps, { from: "next" }, state);
    expect(out.result.is_verse).toBe(true);
    expect(out.result.verse_meanings).toEqual([{ verse: POEM, meaning: MEANING }]);
    expect(String(out.result.note)).toMatch(/normal prose/);

    const mid = book.chunks[0].text.indexOf("నష్ట");
    const resumed = readPassage(deps, { from: "next" }, { ...state, lastBlockSize: 1, resumeOffset: mid });
    expect(resumed.result.verse_meanings).toEqual([{ verse: "నష్టమైన నెంతకష్టమైన", meaning: MEANING }]);
  });

  it("leaves prose passages without verse_meanings", () => {
    const book = parseBook(`# అ\n\n${PROSE}`, meta, { markers: true, verse: true });
    const out = readPassage({ book, index: buildIndex(book.chunks) }, { from: "next" }, state);
    expect(out.result.verse_meanings).toBeUndefined();
    expect(out.result.is_verse).toBeUndefined();
  });
});

describe.each(CATALOG.filter((e) => e.language === "Telugu" && e.verse).map((e) => [e.id, e] as const))("%s meanings file", (id, entry) => {
  const raw = readFileSync(path.join(process.cwd(), "data", entry.file), "utf8");
  const file = path.join(process.cwd(), "data", `${id}.meanings.json`);
  const meanings = (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}) as MeaningFile;
  const book = attachMeanings(parseBook(raw, { ...meta, id }, entry), meanings);
  const verses = book.chunks.flatMap((c) => c.text.split("\n\n").filter(isVerseParagraph));

  it("keys every stored meaning to a verse paragraph the parser finds, and attaches each one", () => {
    expect(verses.length).toBeGreaterThan(0);
    const found = new Set(verses.map(verseKey));
    expect(Object.keys(meanings).filter((k) => !found.has(k))).toEqual([]);
    const covered = verses.filter((v) => meanings[verseKey(v)]).length;
    expect(book.chunks.reduce((n, c) => n + (c.verses?.length ?? 0), 0)).toBe(covered);
  });

  it("stores non-empty Telugu meanings", () => {
    for (const { meaning } of Object.values(meanings)) expect(meaning).toMatch(/[\u0C00-\u0C7F]{3}/);
  });
});
