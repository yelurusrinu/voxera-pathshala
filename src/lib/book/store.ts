import { statSync } from "node:fs";
import { readFile, stat, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { findLanguage } from "@/lib/languages";
import { findUpload, uploadIds, uploadText, visibleUploads, type UploadEntry } from "@/lib/upload/registry";
import { CATALOG, type CatalogEntry } from "./catalog";
import { attachMeanings, type MeaningFile } from "./meanings";
import { cleanNotes } from "./notes";
import { PARSER_VERSION, parseBook } from "./parse";
import { buildIndex, type SearchIndex } from "./search";
import type { Book, CatalogItem } from "./types";

type Entry = CatalogEntry & { stamp?: string };

interface Loaded {
  book: Book;
  index: SearchIndex;
}

const parsed = new Map<string, Promise<Book>>();
const indexed = new Map<string, Promise<Loaded>>();

function remember<T>(cache: Map<string, Promise<T>>, key: string, make: () => Promise<T>): Promise<T> {
  let p = cache.get(key);
  if (!p) {
    const id = key.split("@")[0];
    for (const k of cache.keys()) if (k.split("@")[0] === id) cache.delete(k);
    p = make().catch((err) => {
      cache.delete(key);
      throw err;
    });
    cache.set(key, p);
  }
  return p;
}

const meaningsPath = (entry: CatalogEntry) => path.join(process.cwd(), "data", entry.file.replace(/\.txt$/, ".meanings.json"));
const notesPath = (entry: CatalogEntry) => path.join(process.cwd(), "data", entry.file.replace(/\.txt$/, ".notes.json"));

function mtime(file: string): number {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

// Rebuilding data/ while `next dev` runs must not keep serving the old parse.
function cacheKey(entry: Entry): string {
  if (entry.stamp !== undefined) return `${entry.id}@db:${entry.stamp}`;
  const meanings = entry.verse ? mtime(meaningsPath(entry)) : 0;
  const notes = entry.kind === "textbook" ? mtime(notesPath(entry)) : 0;
  return `${entry.id}@${mtime(path.join(process.cwd(), "data", entry.file))}:${meanings}:${notes}`;
}

function langOf(entry: CatalogEntry): string | undefined {
  return findLanguage(entry.language)?.code;
}

async function readMeanings(entry: CatalogEntry): Promise<MeaningFile | null> {
  try {
    return JSON.parse(await readFile(meaningsPath(entry), "utf8")) as MeaningFile;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

async function readNotes(entry: CatalogEntry): Promise<unknown[] | null> {
  try {
    const file = JSON.parse(await readFile(notesPath(entry), "utf8")) as { lessons?: unknown };
    return Array.isArray(file.lessons) ? file.lessons : null;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

async function readRaw(entry: Entry): Promise<string> {
  if (entry.stamp === undefined) return readFile(path.join(process.cwd(), "data", entry.file), "utf8");
  const text = await uploadText(entry.id);
  if (text === null) throw new Error(`Book ${entry.id} is no longer in the database.`);
  return text;
}

function parseEntry(entry: Entry): Promise<Book> {
  return remember(parsed, cacheKey(entry), async () => {
    const [raw, meanings, notes] = await Promise.all([
      readRaw(entry),
      entry.verse ? readMeanings(entry) : null,
      entry.kind === "textbook" ? readNotes(entry) : null,
    ]);
    const book = parseBook(
      raw,
      {
        id: entry.id,
        title: entry.title,
        author: entry.author,
        language: entry.language,
        lang: langOf(entry),
        source: entry.source,
        kind: entry.kind ?? "story",
      },
      {
        heading: entry.heading,
        markers: entry.markers,
        verse: entry.verse,
        start: entry.start,
        end: entry.end,
        maxChunkChars: entry.maxChunkChars,
      },
    );
    const withMeanings = meanings ? attachMeanings(book, meanings) : book;
    if (entry.ncert) {
      withMeanings.ncert = { code: entry.ncert, chapterFiles: entry.chapterFiles ?? book.chapters.map((_, i) => i + 1) };
    }
    return notes ? { ...withMeanings, notes: withMeanings.chapters.map((_, i) => cleanNotes(notes[i])) } : withMeanings;
  });
}

const UPLOAD_COLORS = ["#B85F06", "#1f8f6b", "#b4532a", "#2E5E7E", "#8C4A2F", "#2f7a5f", "#a3366f", "#7a6a1f"];
const LONG_SCRIPT_LANGS = new Set(["te", "hi", "ta", "kn", "ml", "mr", "bn", "gu", "pa", "or"]);

function uploadEntry(u: UploadEntry): Entry {
  let hash = 0x811c9dc5;
  for (const ch of u.id) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  const added = new Date(u.addedAt);
  const color = UPLOAD_COLORS[(hash >>> 16) % UPLOAD_COLORS.length];
  const common = {
    id: u.id,
    title: u.title,
    author: u.author,
    language: u.language,
    color,
    file: `uploads/${u.id}.txt`,
    markers: true,
    maxChunkChars: LONG_SCRIPT_LANGS.has(u.lang ?? "") ? 1300 : undefined,
    uploaded: true,
    stamp: u.updatedAt ?? u.addedAt,
  };
  if (u.ncert) {
    return {
      ...common,
      kind: "textbook",
      subject: u.subject,
      grade: u.grade,
      blurb: `The NCERT ${u.subject ?? ""} textbook for ${u.grade ?? "school"}, downloaded from ncert.nic.in${u.complete === false ? ". Some chapters are still to come" : ""}.`,
      source: "NCERT textbook, ncert.nic.in",
      sourceUrl: "https://ncert.nic.in/textbook.php",
      ncert: u.ncert,
      chapterFiles: u.chapterFiles,
      ...(u.complete === false ? { partial: true } : {}),
    };
  }
  return {
    ...common,
    blurb: Number.isNaN(added.getTime())
      ? "A book you added to your shelf."
      : `A book you added on ${added.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`,
    source: "Uploaded by you",
    sourceUrl: "",
    ...(u.kind === "textbook" ? { kind: "textbook" as const, subject: "My textbooks" } : {}),
  };
}

export async function allBookIds(): Promise<Set<string>> {
  return new Set([...CATALOG.map((e) => e.id), ...(await uploadIds())]);
}

export async function catalogEntries(viewer: string | null): Promise<Entry[]> {
  const builtIn = new Set(CATALOG.map((e) => e.id));
  return [...CATALOG, ...(await visibleUploads(viewer)).filter((u) => !builtIn.has(u.id)).map(uploadEntry)];
}

export function forgetBook(id: string) {
  for (const cache of [parsed, indexed]) for (const k of cache.keys()) if (k.split("@")[0] === id) cache.delete(k);
}

export async function loadBook(id: string, viewer: string | null): Promise<Loaded | null> {
  const builtIn = CATALOG.find((e) => e.id === id);
  const upload = builtIn ? null : await findUpload(id, viewer);
  const entry: Entry | null = builtIn ?? (upload ? uploadEntry(upload) : null);
  if (!entry) return null;
  return remember(indexed, cacheKey(entry), async () => {
    const book = await parseEntry(entry);
    return { book, index: buildIndex(book.chunks) };
  });
}

interface Counts {
  key: string;
  chapters: number;
  passages: number;
}

const COUNTS_FILE = path.join(process.cwd(), ".next", "cache", "voxera-book-counts.json");
let countsOnDisk: Promise<Record<string, Counts>> | null = null;

function readCounts(): Promise<Record<string, Counts>> {
  countsOnDisk ??= readFile(COUNTS_FILE, "utf8")
    .then((s) => JSON.parse(s) as Record<string, Counts>)
    .catch(() => ({}));
  return countsOnDisk;
}

async function countsFor(entry: Entry): Promise<Counts> {
  const version = entry.stamp !== undefined ? `db:${entry.stamp}` : await stat(path.join(process.cwd(), "data", entry.file)).then((i) => `${i.size}:${i.mtimeMs}`);
  const key = `${PARSER_VERSION}:${version}:${entry.maxChunkChars ?? ""}:${entry.verse ?? ""}`;
  const saved = (await readCounts())[entry.id];
  if (saved?.key === key) return saved;
  const book = await parseEntry(entry);
  const fresh = { key, chapters: book.chapters.length, passages: book.chunks.length };
  const all = { ...(await readCounts()), [entry.id]: fresh };
  countsOnDisk = Promise.resolve(all);
  await mkdir(path.dirname(COUNTS_FILE), { recursive: true })
    .then(() => writeFile(COUNTS_FILE, JSON.stringify(all)))
    .catch(() => {});
  return fresh;
}

export async function listBooks(viewer: string | null): Promise<CatalogItem[]> {
  const items = await Promise.all(
    (await catalogEntries(viewer)).map(async (entry): Promise<CatalogItem | null> => {
      try {
        const counts = await countsFor(entry);
        return {
          id: entry.id,
          title: entry.title,
          author: entry.author,
          blurb: entry.blurb,
          language: entry.language,
          lang: langOf(entry),
          source: entry.source,
          color: entry.color,
          chapters: counts.chapters,
          passages: counts.passages,
          kind: entry.kind ?? "story",
          ...(entry.subject ? { subject: entry.subject } : {}),
          ...(entry.grade ? { grade: entry.grade } : {}),
          ...(entry.uploaded ? { uploaded: true } : {}),
          ...(entry.ncert ? { ncert: entry.ncert } : {}),
          ...(entry.partial ? { partial: true } : {}),
        };
      } catch {
        console.error("book failed to load", entry.id);
        return null;
      }
    }),
  );
  return items.filter((i): i is CatalogItem => i !== null);
}
