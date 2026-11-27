import { METER_LABEL } from "./sentences";
import type { Book, BookKind, Chapter, Chunk } from "./types";

const START = /^\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG EBOOK.*$/m;
const END = /^\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG EBOOK.*$/m;
const WIKISOURCE_END = /^.*ఈ డిజిటల్ విడుదల గురించి.*$/m;
export const DEFAULT_HEADING = /^CHAPTER [IVXLCDM\d]+\.?$/;

export const MAX_CHUNK_CHARS = 900;
// store.ts caches chapter/passage counts on disk under this; bump it when parsing or chunking changes.
export const PARSER_VERSION = 2;

const VERSE_NUMBER = /^[(\[]?[\d౦-౯]+[)\].]?$/;
const SUB_LABEL = /^(?:ఆ|తే|గీ)$/;
const MAX_POEM_LINES = 40;

export interface ParseOptions {
  heading?: RegExp;
  markers?: boolean;
  verse?: boolean;
  start?: RegExp;
  end?: RegExp;
  maxChunkChars?: number;
}

export function normalizeText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").normalize("NFC").replace(/[﻿​⁠]/g, "");
}

export function stripGutenbergBoilerplate(raw: string, opts: Pick<ParseOptions, "start" | "end"> = {}): string {
  const text = normalizeText(raw);
  const start = text.match(opts.start ?? START);
  const end = text.match(opts.end ?? END) ?? text.match(WIKISOURCE_END);
  const from = start ? (start.index ?? 0) + start[0].length : 0;
  const to = end ? end.index ?? text.length : text.length;
  return text.slice(from, to).trim();
}

function cleanLine(line: string): string {
  return line
    .replace(/\[\s*\d+\s*\]|\[మార్చు\]/g, "")
    .replace(/_{2,}/g, " — ")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/[ \t ]+/g, " ")
    .trim();
}

function cleanParagraph(block: string): string {
  return cleanLine(
    block
      .split("\n")
      .map((l) => l.trim())
      .join(" "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

function isJunk(p: string): boolean {
  return (
    p.length === 0 ||
    /^(\*\s*)+$/.test(p) ||
    /^[IVXLC]+\.$/.test(p) ||
    /^[\s.·…_—–-]+$/.test(p) ||
    /^[\d౦-౯]+$/.test(p) ||
    /(?:\. ?){8,}/.test(p)
  );
}

interface RawChapter {
  title: string;
  paragraphs: string[];
}

export function splitChapters(body: string, heading: RegExp = DEFAULT_HEADING): RawChapter[] {
  const lines = body.split("\n");
  const chapters: RawChapter[] = [];
  let current: { title: string; lines: string[] } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (heading.test(line)) {
      if (current) chapters.push(finish(current));
      const subtitle = (lines[i + 1] ?? "").trim();
      const label = titleCase(line.replace(/\.$/, ""));
      current = { title: subtitle ? `${label}: ${subtitle}` : label, lines: [] };
      if (subtitle) i++;
      continue;
    }
    if (current) current.lines.push(lines[i]);
  }
  if (current) chapters.push(finish(current));

  if (chapters.length === 0) {
    return [finish({ title: "Full text", lines })];
  }
  return chapters;
}

export function splitMarkedChapters(body: string, verse = false): RawChapter[] {
  const chapters: { title: string; lines: string[] }[] = [];
  for (const line of body.split("\n")) {
    const m = /^# (.+)$/.exec(line.trim());
    if (m) chapters.push({ title: m[1].trim(), lines: [] });
    else if (chapters.length) chapters[chapters.length - 1].lines.push(line);
  }
  if (chapters.length === 0) chapters.push({ title: "Full text", lines: body.split("\n") });
  return chapters.map((c) => ({ title: c.title, paragraphs: verse ? verseParagraphs(c.lines) : finish(c).paragraphs }));
}

export function verseParagraphs(lines: string[]): string[] {
  const out: string[] = [];
  let buf: string[] = [];
  let poem: "table" | "inline" | null = null;
  let label: string | null = null;
  const flush = () => {
    if (label) buf.push(label);
    if (buf.length) out.push(buf.join("\n"));
    buf = [];
    poem = null;
    label = null;
  };

  for (const raw of lines) {
    const line = cleanLine(raw);
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      out.push(heading[1]);
      continue;
    }
    if (METER_LABEL.test(line) || (poem === "table" && SUB_LABEL.test(line))) {
      if (poem !== "table" || buf.length === 0) flush();
      poem = "table";
      label = line.endsWith(".") ? line : `${line}.`;
      continue;
    }
    if (poem !== "table" && METER_LABEL.test(line.split(" ")[0])) {
      flush();
      buf.push(line);
      poem = "inline";
      continue;
    }
    if (VERSE_NUMBER.test(line)) {
      flush();
      continue;
    }
    if (!line) {
      if (poem !== "table") flush();
      continue;
    }
    if (isJunk(line)) continue;
    buf.push(label ? `${label} ${line}` : line);
    label = null;
    if (poem && buf.length >= MAX_POEM_LINES) flush();
  }
  flush();
  return out.filter((p) => !isJunk(p));
}

export function isVerseParagraph(p: string): boolean {
  return p.includes("\n") || METER_LABEL.test(p.split(" ")[0]);
}

function titleCase(s: string): string {
  if (s !== s.toUpperCase() || !/[A-Z]{4}/.test(s.replace(/^(CHAPTER )?[IVXLCDM]+\.? ?/, ""))) return s;
  return s.replace(/^([IVXLCDM]+\. )?(.*)$/, (_, num: string | undefined, rest: string) =>
    (num ?? "") + rest.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()),
  );
}

function finish(c: { title: string; lines: string[] }): RawChapter {
  const paragraphs = c.lines
    .join("\n")
    .split(/\n\s*\n/)
    .map(cleanParagraph)
    .filter((p) => !isJunk(p));
  return { title: c.title, paragraphs };
}

export function chunkParagraphs(paragraphs: string[], maxChars = MAX_CHUNK_CHARS) {
  const out: { paragraphStart: number; text: string }[] = [];
  let buf: string[] = [];
  let start = 0;
  let size = 0;

  paragraphs.forEach((p, i) => {
    if (buf.length > 0 && size + p.length > maxChars) {
      out.push({ paragraphStart: start, text: buf.join("\n\n") });
      buf = [];
      size = 0;
    }
    if (buf.length === 0) start = i;
    buf.push(p);
    size += p.length;
  });
  if (buf.length > 0) out.push({ paragraphStart: start, text: buf.join("\n\n") });
  return out;
}

export function parseBook(
  raw: string,
  meta: { id: string; title: string; author: string; source: string; language: string; lang?: string; kind?: BookKind },
  options: RegExp | ParseOptions = DEFAULT_HEADING,
): Book {
  const opts: ParseOptions = options instanceof RegExp ? { heading: options } : options;
  const body = stripGutenbergBoilerplate(raw, opts);
  const rawChapters = opts.markers ? splitMarkedChapters(body, opts.verse) : splitChapters(body, opts.heading);
  const chapters: Chapter[] = [];
  const chunks: Chunk[] = [];

  rawChapters.forEach((rc, chapterIndex) => {
    const firstChunk = chunks.length;
    for (const piece of chunkParagraphs(rc.paragraphs, opts.maxChunkChars)) {
      chunks.push({
        index: chunks.length,
        chapterIndex,
        chapterTitle: rc.title,
        paragraphStart: piece.paragraphStart,
        text: piece.text,
      });
    }
    if (chunks.length > firstChunk) {
      chapters.push({
        index: chapterIndex,
        title: rc.title,
        firstChunk,
        lastChunk: chunks.length - 1,
      });
    }
  });

  return { ...meta, chapters, chunks };
}
