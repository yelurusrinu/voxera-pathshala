import { pdfLines } from "@/lib/upload/pdf";
import type { UploadChapter } from "@/lib/upload/text";

const REPRINT = /\s*Reprint\s*(?:20\d\d\s*[-–]\s*\d\d)?\s*$/;
const BULLET = /^n (?=\S)/;
const STUTTER = /(.{3,40}?)\1{2,}/g;
const CHAPTER_MARK = /^(?:\d{1,2}\s*)?(?:CHAPTER|Chapter|अध्याय)\s*[\d०-९]{0,2}$/;

const edgeKey = (line: string) =>
  line
    .replace(/[\d०-९]+/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s|·•:–-]+|[\s|·•:–-]+$/g, "")
    .trim();

const tidy = (line: string) => line.replace(STUTTER, "$1").replace(REPRINT, "").replace(BULLET, "").trim();

export const pageLines = (pages: string[]) => pages.map((p) => p.split("\n").map(tidy).filter(Boolean));

const edges = (lines: string[]) => new Set([...lines.slice(0, 2), ...lines.slice(-2)]);

export function headerCounts(pages: string[][]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const lines of pages.slice(1)) {
    for (const l of edges(lines)) {
      const key = edgeKey(l);
      if (key.length >= 3 && key.length < 60 && /[\d०-९]/.test(l)) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

export function bookHeaders(chapters: Map<string, number>[]): Set<string> {
  const seen = new Map<string, number>();
  for (const c of chapters) for (const k of c.keys()) seen.set(k, (seen.get(k) ?? 0) + 1);
  const min = Math.max(2, chapters.length / 2);
  return new Set([...seen].filter(([, n]) => n >= min).map(([k]) => k));
}

export function headerTitle(counts: Map<string, number>, book: Set<string>): string | undefined {
  const best = [...counts].filter(([k, n]) => n >= 2 && !book.has(k)).sort((a, b) => b[1] - a[1])[0];
  return best?.[0];
}

export function chapterTitle(firstPage: string[], fallback: string, skip: Set<string> = new Set()): string {
  const top = firstPage.slice(0, 8).filter((l) => !skip.has(edgeKey(l)));
  const mark = top.findIndex((l) => CHAPTER_MARK.test(l));
  const lines = mark > 0 ? top.slice(0, mark) : mark === 0 ? top.slice(1, 3) : top.slice(0, 1);
  const title = lines
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\s*[\d०-९]{1,2}$/, "")
    .trim();
  return title.length >= 3 && title.length <= 90 ? title : fallback;
}

const ITEM_END = /[.?!)\]।:;”"'’]$/;
const ITEM_START = /^(?:[\d०-९]{1,2}\.\s+[\p{Lu}\p{Lo}\[(“"‘]|\((?:[a-h]|i{1,3}|iv|vi{0,3}|ix|x)\)\s+[\p{Lu}\[(])/u;
const LABEL = /(?:Fig|Figs|Eq|Eqs|No|Nos|Sec|Table|Chapter|Activity|Page|Pg|Ex|Example|Question|Q)\.\s*$/;

export function splitItems(paragraph: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of paragraph.matchAll(/\s+/g)) {
    const at = m.index + m[0].length;
    const before = paragraph.slice(start, m.index);
    if (before && ITEM_END.test(before) && !LABEL.test(before) && ITEM_START.test(paragraph.slice(at))) {
      out.push(before);
      start = at;
    }
  }
  out.push(paragraph.slice(start));
  return out;
}

export function ncertChapter(
  pages: string[] | string[][],
  fallbackTitle: string,
  context: { book?: Set<string>; title?: string } = {},
): UploadChapter {
  const split = typeof pages[0] === "string" ? pageLines(pages as string[]) : (pages as string[][]);
  const counts = headerCounts(split);
  const strip = new Set([...(context.book ?? []), ...[...counts].filter(([, n]) => n >= Math.max(2, split.length / 4)).map(([k]) => k)]);
  if (context.title) strip.add(context.title);
  const kept = split.map((lines, i) =>
    lines.filter((l, j) => !((j < 2 || j >= lines.length - 2) && strip.has(edgeKey(l))) && !(i === 0 && CHAPTER_MARK.test(l))),
  );
  const title = context.title ?? chapterTitle(split[0] ?? [], fallbackTitle, strip);
  const titleWords = title.toLowerCase().split(" ");
  const first = kept[0] ?? [];
  let skip = 0;
  for (let used = 0; skip < first.length && used < titleWords.length; skip++) {
    const words = edgeKey(first[skip]).toLowerCase().split(" ");
    if (words.join(" ") !== titleWords.slice(used, used + words.length).join(" ")) break;
    used += words.length;
  }
  kept[0] = first.slice(skip);
  const paragraphs = pdfLines(kept.map((l) => l.join("\n"))).filter(Boolean).flatMap(splitItems);
  return { title, paragraphs };
}
