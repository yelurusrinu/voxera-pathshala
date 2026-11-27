import { createHash } from "node:crypto";
import { isVerseParagraph } from "./parse";
import type { Book, Chunk, VerseMeaning } from "./types";

export type MeaningFile = Record<string, { meaning: string }>;

// Must match verse_key in scripts/telugu-gemini.py.
export function verseKey(text: string): string {
  const letters = text.normalize("NFC").replace(/[^ఀ-౿]/g, "");
  return createHash("sha1").update(letters).digest("hex").slice(0, 16);
}

export function chunkVerses(text: string, meanings: MeaningFile): VerseMeaning[] {
  const out: VerseMeaning[] = [];
  let start = 0;
  for (const para of text.split("\n\n")) {
    const meaning = isVerseParagraph(para) ? meanings[verseKey(para)]?.meaning : undefined;
    if (meaning) out.push({ start, end: start + para.length, meaning });
    start += para.length + 2;
  }
  return out;
}

export function attachMeanings(book: Book, meanings: MeaningFile): Book {
  const chunks = book.chunks.map((c): Chunk => {
    const verses = chunkVerses(c.text, meanings);
    return verses.length ? { ...c, verses } : c;
  });
  return { ...book, chunks };
}
