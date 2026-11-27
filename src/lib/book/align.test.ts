import { describe, expect, it } from "vitest";
import { alignWords, bookWords, normalizeWord, spokenWords, wordAt } from "./align";

const passage = "Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do.";

describe("word alignment", () => {
  it("finds book words with exact offsets", () => {
    const words = bookWords(passage);
    expect(words.slice(0, 3).map((w) => passage.slice(w.start, w.end))).toEqual(["Alice", "was", "beginning"]);
    expect(bookWords("Oh dear! I’ll be late", 3).map((w) => w.norm)).toEqual(["dear", "ill", "be", "late"]);
  });

  it("spreads each transcript piece's words across the time until the next piece", () => {
    const words = spokenWords(
      [
        { at: 0, text: "Alice was beginning " },
        { at: 0.72, text: "to get very" },
      ],
      15,
    );
    expect(words.map((w) => w.norm)).toEqual(["alice", "was", "beginning", "to", "get", "very"]);
    expect(words[0].time).toBe(0);
    expect(words[1].time).toBeCloseTo(0.72 * (6 / 20), 5);
    expect(words[3].time).toBeCloseTo(0.72, 5);
  });

  it("maps a real Gemini read-aloud onto the book and picks the word being spoken", () => {
    const pieces = [
      { at: 0, text: "Alice was beginning " },
      { at: 0.72, text: "to get very" },
      { at: 1.72, text: " tired of sitting" },
      { at: 2.72, text: " by her sister" },
      { at: 3.72, text: " on the bank, and" },
    ];
    const book = bookWords(passage);
    const mapped = alignWords(spokenWords(pieces, 15), book);
    expect(mapped.length).toBe(16);
    const at = (t: number) => passage.slice(book[wordAt(mapped, t)!].start, book[wordAt(mapped, t)!].end);
    expect(at(0.05)).toBe("Alice");
    expect(at(0.8)).toBe("to");
    expect(at(1.0)).toBe("get");
    expect(at(2.0)).toBe("tired");
    expect(at(3.9)).toBe("on");
    expect(wordAt(mapped, -1)).toBeNull();
  });

  it("skips words the reader added and survives small transcription differences", () => {
    const book = bookWords(passage);
    const spoken = spokenWords([{ at: 0, text: "Let's continue. Alice was begining to get very tired" }], 15);
    const mapped = alignWords(spoken, book);
    expect(mapped.map((m) => book[m.word].norm)).toEqual(["alice", "was", "to", "get", "very", "tired"]);
  });

  it("matches nothing when the speech is a retelling in another language", () => {
    const spoken = spokenWords([{ at: 0, text: "ఆలిస్ తన అక్క పక్కన కూర్చుంది" }], 15);
    expect(alignWords(spoken, bookWords(passage))).toEqual([]);
  });
});

describe("Telugu word alignment", () => {
  const text = "పూర్వము హరిశ్చంద్రుఁడను ఒక రాజు కలఁడు. రాముఁడు వనమునకు పోయెను. సీతయు లక్ష్మణుఁడును రామునివెంట నడచిరి.";
  const book = bookWords(text);
  const words = (mapped: { word: number }[]) => mapped.map((m) => text.slice(book[m.word].start, book[m.word].end));

  it("keeps combining marks, ZWNJ and arasunna inside words and normalises them away", () => {
    expect(book.slice(0, 2).map((w) => text.slice(w.start, w.end))).toEqual(["పూర్వము", "హరిశ్చంద్రుఁడను"]);
    expect(normalizeWord("చేసెన్\u200Cగాక")).toBe(normalizeWord("చేసెన్గాక"));
    expect(normalizeWord("కలఁడు")).toBe("కలడు");
    expect(normalizeWord("రా\u0C2E\u0C41".normalize("NFD"))).toBe("రాము");
  });

  it("joins words that Gemini split across transcript pieces", () => {
    const spoken = spokenWords(
      [
        { at: 0, text: "పూర్వము హరిశ్చం" },
        { at: 1, text: "ద్రుడను ఒక రాజు" },
      ],
      12,
    );
    expect(spoken.map((w) => w.norm)).toEqual(["పూర్వము", "హరిశ్చంద్రుడను", "ఒక", "రాజు"]);
    expect(spoken[1].time).toBeLessThan(1);
  });

  it("maps a spoken reading with modern spellings onto the old text", () => {
    const pieces = [
      { at: 0, text: "పూర్వము హరిశ్చంద్రుడను ఒక" },
      { at: 2, text: " రాజు కలడు. రాముడు వనానికి" },
      { at: 4, text: " పోయెను. సీతయు లక్ష్మణుడును రాముని వెంట నడిచిరి." },
    ];
    const mapped = alignWords(spokenWords(pieces, 12), book);
    expect(words(mapped)).toEqual([
      "పూర్వము",
      "హరిశ్చంద్రుఁడను",
      "ఒక",
      "రాజు",
      "కలఁడు",
      "రాముఁడు",
      "పోయెను",
      "సీతయు",
      "లక్ష్మణుఁడును",
      "రామునివెంట",
      "నడచిరి",
    ]);
    const at = (t: number) => text.slice(book[wordAt(mapped, t)!].start, book[wordAt(mapped, t)!].end);
    expect(at(2.1)).toBe("రాజు");
    expect(at(4.3)).toBe("పోయెను");
  });

  it("does not match unrelated short Telugu words", () => {
    const spoken = spokenWords([{ at: 0, text: "ఒక కథ చెప్పు" }], 12);
    expect(words(alignWords(spoken, bookWords("ఆ రాజు వచ్చెను")))).toEqual([]);
  });
});

