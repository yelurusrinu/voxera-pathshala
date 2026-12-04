import type { UploadEntry } from "./registry";

export interface ChapterPart {
  title: string | null;
  text: string;
}

export interface ChapterRow extends ChapterPart {
  n: number;
  number: number;
}

export interface BookRow {
  id: string;
  ncert_code: string | null;
  title: string;
  title_hi: string | null;
  author: string;
  subject: string | null;
  grade: number | null;
  medium: string;
  lang: string | null;
  kind: "story" | "textbook";
  owner: string | null;
  chapters: number;
  complete: boolean;
  chapter_files: number[] | null;
  source: "ncert" | "upload";
  created_at: Date | string;
  updated_at: Date | string;
}

// Must stay identical to splitChapters/joinChapters in scripts/import-registry.mjs.
export function splitChapters(raw: string): ChapterPart[] {
  const parts: { title: string | null; lines: string[] }[] = [];
  for (const line of raw.split("\n")) {
    if (line.startsWith("# ")) parts.push({ title: line.slice(2), lines: [] });
    else if (!parts.length) parts.push({ title: null, lines: [line] });
    else parts[parts.length - 1].lines.push(line);
  }
  return parts.map((p) => ({ title: p.title, text: p.lines.join("\n") }));
}

export function joinChapters(chapters: ChapterPart[]): string {
  return chapters.map((c) => (c.title === null ? c.text : `# ${c.title}\n${c.text}`)).join("\n");
}

export function numberedChapters(entry: Pick<UploadEntry, "ncert" | "chapterFiles">, parts: ChapterPart[]): ChapterRow[] {
  return parts.map((p, n) => ({ ...p, n, number: (entry.ncert ? entry.chapterFiles?.[n] : undefined) ?? n + 1 }));
}

export function mergeChapters(old: ChapterRow[], fresh: ChapterRow[]): ChapterRow[] {
  const byNumber = new Map(old.map((c) => [c.number, c]));
  for (const c of fresh) byNumber.set(c.number, c);
  return [...byNumber.values()].sort((a, b) => a.number - b.number).map((c, n) => ({ ...c, n }));
}

export function gradeNumber(grade: string | undefined): number | null {
  const n = Number(grade?.match(/\d{1,2}/)?.[0]);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
}

const iso = (d: Date | string) => (d instanceof Date ? d.toISOString() : new Date(d).toISOString());

export function entryToRow(entry: UploadEntry, chapters: ChapterRow[], complete = entry.complete !== false): Omit<BookRow, "updated_at"> {
  const ncert = entry.ncert && !entry.owner ? entry.ncert : null;
  return {
    id: entry.id,
    ncert_code: ncert,
    title: entry.title,
    title_hi: entry.titleHi ?? null,
    author: entry.author,
    subject: entry.subject ?? null,
    grade: gradeNumber(entry.grade),
    medium: entry.language,
    lang: entry.lang ?? null,
    kind: entry.kind === "textbook" || ncert ? "textbook" : "story",
    owner: entry.owner ?? null,
    chapters: chapters.length,
    complete,
    chapter_files: ncert ? chapters.map((c) => c.number) : null,
    source: ncert ? "ncert" : "upload",
    created_at: entry.addedAt,
  };
}

export function rowToEntry(row: BookRow): UploadEntry {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    language: row.medium,
    ...(row.lang ? { lang: row.lang } : {}),
    addedAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    source: "upload",
    ...(row.kind === "textbook" ? { kind: "textbook" as const } : {}),
    ...(row.ncert_code ? { ncert: row.ncert_code } : {}),
    ...(row.title_hi ? { titleHi: row.title_hi } : {}),
    ...(row.subject ? { subject: row.subject } : {}),
    ...(row.grade ? { grade: `Class ${row.grade}` } : {}),
    complete: row.complete,
    ...(row.chapter_files ? { chapterFiles: row.chapter_files } : {}),
    ...(row.owner ? { owner: row.owner } : {}),
  };
}
