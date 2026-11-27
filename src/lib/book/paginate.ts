import type { Book } from "./types";

export interface PageLayout {
  charsPerLine: number;
  lines: number;
}

export const DEFAULT_LAYOUT: PageLayout = { charsPerLine: 58, lines: 20 };

export const HEADING_LINES = 5;
const PARAGRAPH_GAP = 0.4;
const MIN_SPLIT_LINES = 3;

export interface PageItem {
  chunk: number;
  offset: number;
  text: string;
  continued: boolean;
}

export interface Page {
  number: number;
  chapterIndex: number;
  chapterTitle: string;
  startsChapter: boolean;
  items: PageItem[];
}

// Telugu aksharas measured 1.85x BookPages' CHAR_WIDTH (Chrome, 16px, 8198 clusters); 1.9 leaves room for wrapping.
export const CLUSTER_WIDTH = 1.9;
const COMPLEX = /[\u0C00-\u0C7F]/;

// Intl.Segmenter took 8.8 s to paginate the 4M-char Mahabharatam; this per-code-unit walk gives the same akshara count.
function charWidth(code: number, prev: number): number {
  if (code < 0x0c00 || code > 0x0c7f) return code === 0x200c || code === 0x200d ? 0 : 1;
  if (code <= 0x0c04 || (code >= 0x0c3c && code <= 0x0c56) || code === 0x0c62 || code === 0x0c63) return 0;
  if (prev === 0x0c4d && code >= 0x0c15 && code <= 0x0c39) return 0;
  return CLUSTER_WIDTH;
}

export function textWidth(text: string): number {
  if (!COMPLEX.test(text)) return text.length;
  let width = 0;
  for (let i = 0; i < text.length; i++) width += charWidth(text.charCodeAt(i), text.charCodeAt(i - 1));
  return width;
}

function rows(text: string, charsPerLine: number): number {
  if (!text.includes("\n")) return Math.ceil(textWidth(text) / charsPerLine);
  return text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(textWidth(line) / charsPerLine)), 0);
}

export function linesFor(text: string, charsPerLine: number): number {
  return rows(text, charsPerLine) + PARAGRAPH_GAP;
}

function cutBefore(text: string, budget: number): number {
  if (!COMPLEX.test(text)) return budget;
  let used = 0;
  for (let i = 0; i < text.length; i++) {
    const w = charWidth(text.charCodeAt(i), text.charCodeAt(i - 1));
    if (w > 0 && used + w > budget) return i;
    used += w;
  }
  return text.length;
}

function splitAt(text: string, maxLines: number, charsPerLine: number): [string, string] {
  if (text.includes("\n")) {
    const lines = text.split("\n");
    let used = 0;
    let fit = 0;
    while (fit < lines.length && used + rows(lines[fit], charsPerLine) <= maxLines) used += rows(lines[fit++], charsPerLine);
    if (fit > 0 && fit < lines.length) return [lines.slice(0, fit).join("\n"), lines.slice(fit).join("\n")];
    if (fit === lines.length) return [text, ""];
  }
  const cut = text.lastIndexOf(" ", cutBefore(text, maxLines * charsPerLine));
  if (cut <= 0) return [text, ""];
  return [text.slice(0, cut), text.slice(cut + 1)];
}

export function paginate(
  book: Pick<Book, "chapters" | "chunks">,
  layout: PageLayout = DEFAULT_LAYOUT,
): Page[] {
  const charsPerLine = Math.max(20, Math.floor(layout.charsPerLine));
  const lines = Math.max(HEADING_LINES + MIN_SPLIT_LINES + 1, Math.floor(layout.lines));
  const pages: Page[] = [];

  for (const chapter of book.chapters) {
    let page: Page | null = null;
    let room = 0;

    const open = (startsChapter: boolean) => {
      page = {
        number: pages.length + 1,
        chapterIndex: chapter.index,
        chapterTitle: chapter.title,
        startsChapter,
        items: [],
      };
      pages.push(page);
      room = lines - (startsChapter ? HEADING_LINES : 0);
    };
    open(true);

    for (let i = chapter.firstChunk; i <= chapter.lastChunk; i++) {
      let paragraphOffset = 0;
      for (const paragraph of book.chunks[i].text.split("\n\n")) {
        let rest = paragraph;
        let offset = paragraphOffset;
        let continued = false;
        paragraphOffset += paragraph.length + 2;
        while (rest) {
          const need = linesFor(rest, charsPerLine);
          if (need <= room) {
            page!.items.push({ chunk: i, offset, text: rest, continued });
            room -= need;
            break;
          }
          if (room >= MIN_SPLIT_LINES) {
            const [head, tail] = splitAt(rest, Math.floor(room - PARAGRAPH_GAP), charsPerLine);
            if (tail) {
              page!.items.push({ chunk: i, offset, text: head, continued });
              offset += head.length + 1;
              rest = tail;
              continued = true;
            }
          }
          if (page!.items.length === 0) {
            page!.items.push({ chunk: i, offset, text: rest, continued });
            room = 0;
            break;
          }
          open(false);
        }
      }
    }
  }
  return pages;
}

export function pageOfOffset(pages: Page[], chunkIndex: number, offset: number): number {
  const found = pages.findIndex((p) =>
    p.items.some(
      (item) => item.chunk === chunkIndex && offset >= item.offset && offset < item.offset + item.text.length + 2,
    ),
  );
  return found >= 0 ? found : pageOfChunk(pages, chunkIndex);
}

export function pageOfChunk(pages: Page[], chunkIndex: number): number {
  const found = pages.findIndex((p) => p.items.some((item) => item.chunk === chunkIndex));
  return found >= 0 ? found : 0;
}
