import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeWord } from "./align";
import { CATALOG } from "./catalog";
import { linesFor, paginate } from "./paginate";
import { parseBook, verseParagraphs } from "./parse";
import { buildIndex, search, tokenize } from "./search";
import { sentenceSpans } from "./sentences";
import { readPassage } from "./tools";

const texts = (text: string) => sentenceSpans(text).map((s) => text.slice(s.start, s.end));
const meta = { id: "t", title: "t", author: "a", source: "test", language: "Telugu" };

const SAMPLE = `﻿# విరాటపర్వము — ప్రథమాశ్వాసము

కృతినిర్మాణప్రస్తావన

వ.

అని సకల బ్రహ్మప్రార్థనంబు సేసి తత్ప్రసా[2]దాసాదిత
భావానందభరితాంతఃకరణుండ నగుచుండి.

2

సీ.

మజ్జనకుండు సమ్మాన్యగౌతమగోత్ర
మహితుండు భాస్కరమంత్రితనయుఁ

తే.

యర్థిఁ గల వచ్చి నాకుఁ బ్రత్యక్ష మగుచు
నిట్టు లనియె.

3

[మార్చు]

. . . . . . . . . . 12

# ఉద్యోగపర్వము — ప్రథమాశ్వాసము

## సభ

అర్జునుఁడు సీతను​ చూచెను___ మరల.

ఈ డిజిటల్ విడుదల గురించి
ఈ ఎలెక్ట్రానిక్ పుస్తకం
`;

describe("Telugu parsing", () => {
  const book = parseBook(SAMPLE, meta, { markers: true, verse: true });

  it("splits chapters at explicit markers and stops at the Wikisource trailer", () => {
    expect(book.chapters.map((c) => c.title)).toEqual(["విరాటపర్వము — ప్రథమాశ్వాసము", "ఉద్యోగపర్వము — ప్రథమాశ్వాసము"]);
    expect(book.chunks.map((c) => c.text).join("")).not.toMatch(/డిజిటల్|ఎలెక్ట్రానిక్/);
  });

  it("keeps each poem as one paragraph with its lines, label first, numbers and footnotes dropped", () => {
    const paras = book.chunks[0].text.split("\n\n");
    expect(paras).toEqual([
      "కృతినిర్మాణప్రస్తావన",
      "వ. అని సకల బ్రహ్మప్రార్థనంబు సేసి తత్ప్రసాదాసాదిత\nభావానందభరితాంతఃకరణుండ నగుచుండి.",
      "సీ. మజ్జనకుండు సమ్మాన్యగౌతమగోత్ర\nమహితుండు భాస్కరమంత్రితనయుఁ\nతే. యర్థిఁ గల వచ్చి నాకుఁ బ్రత్యక్ష మగుచు\nనిట్టు లనియె.",
    ]);
  });

  it("turns section headings into paragraphs and cleans zero-width marks and underscores", () => {
    expect(book.chunks[1].text).toBe("సభ\n\nఅర్జునుఁడు సీతను చూచెను — మరల.");
  });

  it("groups inline-labelled verse until a blank line", () => {
    expect(verseParagraphs(["గీ. పాండుపుత్ర ! నీవు", "వగుటఁ జేసి", "", "ప్రయాణము చేసిరి."])).toEqual([
      "గీ. పాండుపుత్ర ! నీవు\nవగుటఁ జేసి",
      "ప్రయాణము చేసిరి.",
    ]);
  });

  it("NFC-normalises decomposed text", () => {
    const decomposed = "# అ\n\nకొ".normalize("NFD");
    expect(parseBook(decomposed, meta, { markers: true }).chunks[0].text).toBe("కొ".normalize("NFC"));
  });
});

describe("Telugu sentences", () => {
  it("splits at danda and at verse line breaks, but not after a meter label", () => {
    expect(texts("ఉ. రాజకులైకభూషణుఁడు రాజమనో\nజోజయశాలిశౌర్యుఁడు.")).toEqual(["ఉ. రాజకులైకభూషణుఁడు రాజమనో", "జోజయశాలిశౌర్యుఁడు."]);
    expect(texts("धर्मक्षेत्रे कुरुक्षेत्रे। समवेता युयुत्सवः॥ ఇంక.")).toEqual(["धर्मक्षेत्रे कुरुक्षेत्रे।", "समवेता युयुत्सवः॥", "ఇంక."]);
  });
});

describe("Telugu search", () => {
  it("matches modern spellings against old literary forms", () => {
    expect(tokenize("అర్జునుడు")).toEqual(tokenize("అర్జునుఁడు"));
    expect(tokenize("అర్జునుని")).toEqual(tokenize("అర్జునుడు"));
    expect(tokenize("రాజ్యం")).toEqual(tokenize("రాజ్యంబు"));
    expect(tokenize("రాజ్యము")).toEqual(tokenize("రాజ్యం"));
    expect(tokenize("సీతను")).toEqual(tokenize("సీత"));
    expect(tokenize("ముట్టన్‌")).toEqual(["ముట్టన్"]);
  });

  it("drops Telugu stopwords", () => {
    expect(tokenize("సీత మరియు రాముడు గురించి చెప్పండి")).toEqual(tokenize("సీత రాముడు"));
  });

  it("finds the passage about a character from an inflected query", () => {
    const book = parseBook(
      "# ఒకటి\n\nభీముఁడు గదను దాల్చెను.\n\n# రెండు\n\nఅర్జునుండు గాండీవంబు నెక్కుపెట్టెను.\n\nద్రౌపది నవ్వెను.",
      meta,
      { markers: true, verse: true },
    );
    const hits = search(buildIndex(book.chunks), "అర్జునుడి గాండీవం");
    expect(hits[0].chapterTitle).toBe("రెండు");
  });

  it("normalises words for alignment", () => {
    expect(normalizeWord("నాఁ‌")).toBe(normalizeWord("నా"));
  });
});

describe("Telugu pagination and tools", () => {
  const poem = "ఉ. రాజకులైకభూషణుఁడు రాజమనోహరుఁ డన్యరాజతే\nజోజయశాలిశౌర్యుఁడు విశుద్ధయశశ్శరదిందుచంద్రికా\nరాజితసర్వలోకుఁ డపరాజితభూరిభుజాకృపాణధా\nరాజలశాంతశాత్రవపరాగుఁడు రాజమహేంద్రుఁ డున్నతిన్.";

  it("counts each verse line as at least one row and weighs Telugu clusters", () => {
    expect(linesFor(poem, 58)).toBeGreaterThanOrEqual(4);
    expect(linesFor("అ".repeat(50), 58)).toBeGreaterThan(linesFor("a".repeat(50), 58));
  });

  it("splits verse at line breaks without losing text", () => {
    const text = Array.from({ length: 6 }, () => poem).join("\n");
    const book = { chapters: [{ index: 0, title: "x", firstChunk: 0, lastChunk: 0 }], chunks: [{ index: 0, chapterIndex: 0, chapterTitle: "x", paragraphStart: 0, text }] };
    const pages = paginate(book, { charsPerLine: 40, lines: 14 });
    expect(pages.length).toBeGreaterThan(1);
    const items = pages.flatMap((p) => p.items);
    expect(items.map((i) => i.text).join("\n")).toBe(text);
    for (const item of items) expect(text.slice(item.offset, item.offset + item.text.length)).toBe(item.text);
  });

  it("flags verse passages for the model, and leaves prose alone", () => {
    const verse = parseBook(`# అ\n\n${poem}`, meta, { markers: true, verse: true });
    const state = { position: 0, lastBlockSize: 0, furthestRead: -1, spoilerGuard: false, resumeOffset: null };
    const out = readPassage({ book: verse, index: buildIndex(verse.chunks) }, { from: "next" }, state);
    expect(out.result.is_verse).toBe(true);
    expect(String(out.result.note)).toMatch(/normal prose/);
    const prose = parseBook("# అ\n\nపాండవులు ప్రయాణము చేసిరి. వ్యాసుఁడు కానవచ్చెను.", meta, { markers: true, verse: true });
    expect(readPassage({ book: prose, index: buildIndex(prose.chunks) }, { from: "next" }, state).result.is_verse).toBeUndefined();
  });
});

describe("Telugu catalog", () => {
  const expected: Record<string, { chapters: number; first: string }> = {
    "bharata-neeti-kathalu": { chapters: 24, first: "అంగారపర్ణుఁడు — గర్వభంగము" },
    "arya-katha-nidhi": { chapters: 131, first: "ఆడి తప్పరాదు" },
    "photosynthesis-telugu": { chapters: 5, first: "పాఠం 1 — మొక్కలు ఆహారాన్ని ఎలా పొందుతాయి?" },
  };

  it.each(CATALOG.filter((e) => e.language === "Telugu").map((e) => [e.id, e] as const))("parses %s", (id, entry) => {
    const raw = readFileSync(path.join(process.cwd(), "data", entry.file), "utf8");
    const book = parseBook(raw, { ...meta, id }, entry);
    expect(book.chapters).toHaveLength(expected[id].chapters);
    expect(book.chapters[0].title).toBe(expected[id].first);
    const all = book.chunks.map((c) => c.text).join("\n");
    expect(all).not.toMatch(/\[\d+\]|\[మార్చు\]|﻿|​|⁠|(?:\. ){5}|^\d+$/m);
  });
});
