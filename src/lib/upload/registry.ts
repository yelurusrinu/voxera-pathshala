import { randomBytes } from "node:crypto";
import path from "node:path";
import { query, transaction, type Tx } from "@/lib/server/db";
import { entryToRow, joinChapters, mergeChapters, numberedChapters, rowToEntry, splitChapters, type BookRow, type ChapterPart, type ChapterRow } from "./bookRows";

export interface UploadEntry {
  id: string;
  title: string;
  author: string;
  language: string;
  lang?: string;
  addedAt: string;
  updatedAt?: string;
  source: "upload";
  kind?: "story" | "textbook";
  ncert?: string;
  titleHi?: string;
  subject?: string;
  grade?: string;
  complete?: boolean;
  chapterFiles?: number[];
  owner?: string;
}

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ID = 60;

export const uploadsDir = () => path.join(process.cwd(), "data", "uploads");

export function isUploadId(id: unknown): id is string {
  return typeof id === "string" && id.length <= MAX_ID && ID.test(id);
}

export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return slug || "book";
}

export function newUploadId(title: string, taken: (id: string) => boolean = () => false): string {
  for (;;) {
    const id = `${slugify(title)}-${randomBytes(3).toString("hex")}`;
    if (!taken(id)) return id;
  }
}

export function uploadFile(id: string, dir = uploadsDir()): string {
  if (!isUploadId(id)) throw new Error("Invalid upload id.");
  return path.join(dir, `${id}.txt`);
}

// NCERT books are shared; anything else is private to its owner, and ownerless uploads are visible to nobody.
export function canSee(entry: UploadEntry, viewer: string | null): boolean {
  if (entry.ncert && !entry.owner) return true;
  return !!viewer && entry.owner === viewer;
}

const COLUMNS =
  "id, ncert_code, title, title_hi, author, subject, grade, medium, lang, kind, owner, chapters, complete, chapter_files, source, created_at, updated_at";
const VISIBLE = "((owner is null and ncert_code is not null) or owner = $1)";

export async function readUploads(): Promise<UploadEntry[]> {
  return (await query<BookRow>(`select ${COLUMNS} from books order by created_at, id`)).map(rowToEntry);
}

export async function visibleUploads(viewer: string | null): Promise<UploadEntry[]> {
  const rows = await query<BookRow>(`select ${COLUMNS} from books where ${VISIBLE} order by created_at, id`, [viewer]);
  return rows.map(rowToEntry);
}

export async function findUpload(id: string, viewer: string | null): Promise<UploadEntry | null> {
  if (!isUploadId(id)) return null;
  const rows = await query<BookRow>(`select ${COLUMNS} from books where id = $2 and ${VISIBLE}`, [viewer, id]);
  return rows.length ? rowToEntry(rows[0]) : null;
}

export async function uploadIds(): Promise<Set<string>> {
  return new Set((await query<{ id: string }>("select id from books")).map((r) => r.id));
}

export async function uploadText(id: string): Promise<string | null> {
  const rows = await query<{ title: string | null; text: string | null }>(
    "select c.title, c.text from books b left join chapters c on c.book_id = b.id where b.id = $1 order by c.n",
    [id],
  );
  if (!rows.length) return null;
  return joinChapters(rows.filter((r): r is ChapterPart => r.text !== null));
}

export async function ncertChapterFiles(bookIds: string[]): Promise<Record<string, number[]>> {
  const rows = await query<{ id: string; chapter_files: number[] }>(
    "select id, chapter_files from books where id = any($1::text[]) and owner is null and cardinality(chapter_files) > 0",
    [bookIds],
  );
  return Object.fromEntries(rows.map((r) => [r.id, r.chapter_files]));
}

async function writeChapters(tx: Tx, bookId: string, chapters: ChapterRow[]) {
  await tx("delete from chapters where book_id = $1", [bookId]);
  if (!chapters.length) return;
  await tx(
    "insert into chapters (book_id, n, number, title, text) select $1, * from unnest($2::int[], $3::int[], $4::text[], $5::text[])",
    [bookId, chapters.map((c) => c.n), chapters.map((c) => c.number), chapters.map((c) => c.title), chapters.map((c) => c.text)],
  );
}

function rowValues(row: Omit<BookRow, "updated_at">): unknown[] {
  return [
    row.id, row.ncert_code, row.title, row.title_hi, row.author, row.subject, row.grade, row.medium, row.lang,
    row.kind, row.owner, row.chapters, row.complete, row.chapter_files, row.source, row.created_at,
  ];
}

const INSERT = `insert into books (${COLUMNS.replace(", updated_at", "")}, updated_at)
  values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, now())`;

// Shared NCERT books merge by chapter number when an import stops early, so a partial re-import never loses chapters.
export async function saveBook(tx: Tx, entry: UploadEntry, text: string): Promise<UploadEntry> {
  if (!isUploadId(entry.id)) throw new Error("Invalid upload id.");
  const fresh = numberedChapters(entry, splitChapters(text.replaceAll("\0", "")));
  if (entry.owner || !entry.ncert) {
    if (!entry.owner) throw new Error("An uploaded book needs an owner.");
    const inserted = await tx(`${INSERT} on conflict (id) do nothing returning id`, rowValues(entryToRow(entry, fresh)));
    if (!inserted.length) throw new Error("That book id is already taken.");
    await writeChapters(tx, entry.id, fresh);
    return { ...entry, complete: true };
  }

  const placeholder = { ...entryToRow(entry, [], false), chapter_files: null };
  await tx(`${INSERT} on conflict (id) do nothing`, rowValues(placeholder));
  const [held] = await tx<{ owner: string | null; complete: boolean }>("select owner, complete from books where id = $1 for update", [entry.id]);
  if (!held || held.owner) throw new Error("That book id belongs to a private book.");
  const freshComplete = entry.complete !== false;
  const chapters = freshComplete
    ? fresh
    : mergeChapters(await tx<ChapterRow>("select n, number, title, text from chapters where book_id = $1 order by n", [entry.id]), fresh);
  const row = entryToRow(entry, chapters, freshComplete || held.complete);
  await tx(
    `update books set ncert_code = $2, title = $3, title_hi = $4, author = $5, subject = $6, grade = $7, medium = $8, lang = $9,
      kind = $10, owner = $11, chapters = $12, complete = $13, chapter_files = $14, source = $15, updated_at = now() where id = $1`,
    rowValues(row).slice(0, 15),
  );
  await writeChapters(tx, entry.id, chapters);
  return { ...entry, complete: row.complete, chapterFiles: row.chapter_files ?? [] };
}

export function addUpload(entry: UploadEntry, text: string): Promise<UploadEntry> {
  return transaction((tx) => saveBook(tx, entry, text));
}

export async function removeUpload(id: string, owner?: string): Promise<boolean> {
  if (!isUploadId(id)) return false;
  const rows = await query(
    owner === undefined ? "delete from books where id = $1 returning id" : "delete from books where id = $1 and owner = $2 returning id",
    owner === undefined ? [id] : [id, owner],
  );
  return rows.length > 0;
}
