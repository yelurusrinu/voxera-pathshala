import { describe, expect, it } from "vitest";
import { segmentItem, type Segment } from "./segments";

const plain = (text: string): Segment => ({ text, sentence: false, word: false, from: false });
const joined = (segments: Segment[]) => segments.map((s) => s.text).join("");

describe("segmentItem", () => {
  const text = "The cat sat. The dog ran fast. Then it rained.";
  const offset = 100;
  const sentence = { start: offset + 13, end: offset + 30 };
  const word = { start: offset + 21, end: offset + 24 };

  it("marks a word inside a sentence inside the item", () => {
    const segments = segmentItem(text, offset, { sentence, word });
    expect(segments).toEqual([
      plain("The cat sat. "),
      { text: "The dog ", sentence: true, word: false, from: false },
      { text: "ran", sentence: true, word: true, from: false },
      { text: " fast.", sentence: true, word: false, from: false },
      plain(" Then it rained."),
    ]);
    expect(joined(segments)).toBe(text);
  });

  it("splits a word straddling an item boundary across both items", () => {
    const head = "one two thr";
    const tail = "ee four";
    const tailOffset = head.length + 1;
    const straddle = { start: 8, end: tailOffset + 2 };
    const all = { start: 0, end: tailOffset + tail.length };
    const a = segmentItem(head, 0, { sentence: all, word: straddle });
    const b = segmentItem(tail, tailOffset, { sentence: all, word: straddle });
    expect(a).toEqual([
      { text: "one two ", sentence: true, word: false, from: false },
      { text: "thr", sentence: true, word: true, from: false },
    ]);
    expect(b).toEqual([
      { text: "ee", sentence: true, word: true, from: false },
      { text: " four", sentence: true, word: false, from: false },
    ]);
  });

  it("clips a sentence that starts before the item", () => {
    const segments = segmentItem(text, offset, { sentence: { start: 10, end: offset + 12 } });
    expect(segments).toEqual([{ text: "The cat sat.", sentence: true, word: false, from: false }, plain(" The dog ran fast. Then it rained.")]);
  });

  it("returns one plain segment with no ranges", () => {
    expect(segmentItem(text, offset, {})).toEqual([plain(text)]);
    expect(segmentItem(text, offset, { sentence: null, word: null, from: null })).toEqual([plain(text)]);
  });

  it("marks the from-here range", () => {
    const segments = segmentItem(text, offset, { from: sentence });
    expect(segments).toEqual([
      plain("The cat sat. "),
      { text: "The dog ran fast.", sentence: false, word: false, from: true },
      plain(" Then it rained."),
    ]);
  });

  it("ignores ranges outside the item", () => {
    const outside = { start: 0, end: offset };
    const after = { start: offset + text.length, end: offset + text.length + 20 };
    expect(segmentItem(text, offset, { sentence: outside, word: after, from: outside })).toEqual([plain(text)]);
  });

  it("always concatenates back to the item text", () => {
    const cases = [
      { sentence, word, from: { start: offset, end: offset + 12 } },
      { sentence: { start: 0, end: 1000 }, word: { start: offset + 45, end: offset + 60 } },
      { word: { start: offset - 3, end: offset + 2 }, from: { start: offset + 5, end: offset + 5 } },
    ];
    for (const ranges of cases) expect(joined(segmentItem(text, offset, ranges))).toBe(text);
    expect(joined(segmentItem("", 0, { sentence }))).toBe("");
  });
});
