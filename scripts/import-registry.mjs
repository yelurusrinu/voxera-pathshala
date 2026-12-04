// One-time, idempotent copy of data/uploads (index.json + <id>.txt) into the books/chapters tables.
// data/uploads is only read, never changed. A row the app wrote later (newer updated_at) is left alone.
// Usage: node --env-file-if-exists=.env.local scripts/import-registry.mjs [--dry-run]
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import pg from "pg";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = path.join(root, "data", "uploads");
const dryRun = process.argv.includes("--dry-run");
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL first (it is read from .env.local).");
  process.exit(1);
}

// Must stay identical to splitChapters/joinChapters in src/lib/upload/bookRows.ts.
function splitChapters(raw) {
  const parts = [];
  for (const line of raw.split("\n")) {
    if (line.startsWith("# ")) parts.push({ title: line.slice(2), lines: [] });
    else if (!parts.length) parts.push({ title: null, lines: [line] });
    else parts[parts.length - 1].lines.push(line);
  }
  return parts.map((p) => ({ title: p.title, text: p.lines.join("\n") }));
}

const joinChapters = (chapters) => chapters.map((c) => (c.title === null ? c.text : `# ${c.title}\n${c.text}`)).join("\n");

const catalogSource = readFileSync(path.join(root, "src/lib/ncert/catalog.ts"), "utf8");
const catalog = new Map(
  [...catalogSource.matchAll(/book\("([a-z0-9]+)", (\d+), "([^"]+)", "([^"]+)", "(English|Hindi)", (\d+)\)/g)].map((m) => [
    m[1],
    { code: m[1], cls: Number(m[2]), subject: m[3], title: m[4], medium: m[5], chapters: Number(m[6]) },
  ]),
);
const titleHi = new Map([...catalogSource.matchAll(/^ {2}([a-z]{4}\d): "([^"]+)",$/gm)].map((m) => [m[1], m[2]]));

const valid = (e) =>
  e && typeof e.id === "string" && e.id.length <= 60 && ID.test(e.id) && typeof e.title === "string" && typeof e.author === "string" && typeof e.language === "string";

const indexed = JSON.parse(readFileSync(path.join(dir, "index.json"), "utf8")).filter(valid);
const known = new Set(indexed.map((e) => e.id));
const orphans = readdirSync(dir)
  .filter((f) => f.endsWith(".txt") && !known.has(f.slice(0, -4)))
  .map((f) => f.slice(0, -4));

const skipped = [];
// Postgres text cannot hold NUL; some PDF extractions left a few in the .txt files.
const readText = (file) => readFileSync(file, "utf8").replaceAll("\0", "");
const withNul = [];
const sources = indexed.map((e) => ({ entry: e, text: readText(path.join(dir, `${e.id}.txt`)), recovered: false }));
for (const id of orphans) {
  const book = id.startsWith("ncert-") ? catalog.get(id.slice(6)) : undefined;
  if (!book) {
    skipped.push(`${id} (no index entry and not an NCERT catalog book)`);
    continue;
  }
  const file = path.join(dir, `${id}.txt`);
  const text = readText(file);
  const count = splitChapters(text).filter((c) => c.title !== null).length;
  const hi = book.medium === "Hindi" ? titleHi.get(book.code) : undefined;
  sources.push({
    recovered: true,
    text,
    entry: {
      id,
      title: `${hi ?? book.title} · Class ${book.cls}`,
      author: "NCERT",
      language: book.medium,
      lang: book.medium === "Hindi" ? "hi" : "en",
      addedAt: statSync(file).mtime.toISOString(),
      kind: "textbook",
      ncert: book.code,
      subject: book.subject,
      grade: `Class ${book.cls}`,
      complete: count === book.chapters,
      chapterFiles: Array.from({ length: count }, (_, i) => i + 1),
    },
  });
}

function rowOf({ entry, text }) {
  const parts = splitChapters(text);
  const ncert = entry.ncert && !entry.owner ? entry.ncert : null;
  const chapters = parts.map((p, n) => ({ ...p, n, number: (ncert ? entry.chapterFiles?.[n] : undefined) ?? n + 1 }));
  const grade = Number(entry.grade?.match(/\d{1,2}/)?.[0]);
  return {
    chapters,
    values: [
      entry.id,
      ncert,
      entry.title,
      entry.titleHi ?? (ncert ? titleHi.get(ncert) : undefined) ?? null,
      entry.author,
      entry.subject ?? null,
      Number.isInteger(grade) && grade >= 1 && grade <= 12 ? grade : null,
      entry.language,
      entry.lang ?? null,
      entry.kind === "textbook" || ncert ? "textbook" : "story",
      entry.owner ?? null,
      chapters.length,
      entry.complete !== false,
      ncert ? chapters.map((c) => c.number) : null,
      ncert ? "ncert" : "upload",
      entry.addedAt,
    ],
  };
}

const problems = [];
for (const s of sources) {
  if (joinChapters(splitChapters(s.text)) !== s.text) problems.push(`${s.entry.id}: text does not round-trip`);
  if (s.entry.ncert && s.entry.chapterFiles && s.entry.chapterFiles.length !== splitChapters(s.text).length)
    problems.push(`${s.entry.id}: ${splitChapters(s.text).length} chapters but ${s.entry.chapterFiles.length} chapter files`);
  if (!s.entry.ncert && !s.entry.owner) problems.push(`${s.entry.id}: upload without an owner`);
}

for (const f of readdirSync(dir)) if (f.endsWith(".txt") && readFileSync(path.join(dir, f), "utf8").includes("\0")) withNul.push(f);
if (withNul.length) console.log(`NUL characters dropped in: ${withNul.join(", ")}`);
console.log(`index.json: ${indexed.length} books; orphan .txt files: ${orphans.length} (${sources.length - indexed.length} recoverable)`);
for (const s of skipped) console.log(`skip ${s}`);
if (problems.length) {
  for (const p of problems) console.error(`problem ${p}`);
  process.exit(1);
}
if (dryRun) process.exit(0);

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
});
const counts = async () => (await pool.query("select (select count(*) from books)::int books, (select count(*) from chapters)::int chapters")).rows[0];

try {
  await pool.query(readFileSync(path.join(root, "db", "books.sql"), "utf8"));
  const before = await counts();
  let written = 0;
  let kept = 0;
  for (const s of sources) {
    const { chapters, values } = rowOf(s);
    const client = await pool.connect();
    try {
      await client.query("begin");
      const res = await client.query(
        `insert into books (id, ncert_code, title, title_hi, author, subject, grade, medium, lang, kind, owner, chapters, complete, chapter_files, source, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $16)
         on conflict (id) do update set ncert_code = excluded.ncert_code, title = excluded.title, title_hi = excluded.title_hi,
           author = excluded.author, subject = excluded.subject, grade = excluded.grade, medium = excluded.medium, lang = excluded.lang,
           kind = excluded.kind, chapters = excluded.chapters, complete = excluded.complete, chapter_files = excluded.chapter_files,
           source = excluded.source, created_at = excluded.created_at, updated_at = excluded.updated_at
         where books.updated_at <= excluded.updated_at and books.owner is not distinct from excluded.owner
         returning id`,
        values,
      );
      if (res.rowCount) {
        await client.query("delete from chapters where book_id = $1", [s.entry.id]);
        await client.query(
          "insert into chapters (book_id, n, number, title, text) select $1, * from unnest($2::int[], $3::int[], $4::text[], $5::text[])",
          [s.entry.id, chapters.map((c) => c.n), chapters.map((c) => c.number), chapters.map((c) => c.title), chapters.map((c) => c.text)],
        );
        written++;
      } else {
        kept++;
      }
      await client.query("commit");
    } catch (err) {
      await client.query("rollback").catch(() => {});
      throw new Error(`${s.entry.id}: ${err.message}`);
    } finally {
      client.release();
    }
  }
  const after = await counts();
  console.log(`before: ${before.books} books, ${before.chapters} chapters; written ${written}, kept newer ${kept}; after: ${after.books} books, ${after.chapters} chapters`);

  const mismatched = [];
  for (const s of sources) {
    const [book] = (await pool.query("select chapters, complete, chapter_files from books where id = $1", [s.entry.id])).rows;
    const rows = (await pool.query("select title, text from chapters where book_id = $1 order by n", [s.entry.id])).rows;
    const { values } = rowOf(s);
    if (!book) mismatched.push(`${s.entry.id}: missing`);
    else if (book.chapters !== rows.length) mismatched.push(`${s.entry.id}: chapters column ${book.chapters} but ${rows.length} rows`);
    else if (joinChapters(rows) !== s.text && book.chapters === values[11]) mismatched.push(`${s.entry.id}: text differs`);
    else if (book.complete !== values[12] || JSON.stringify(book.chapter_files) !== JSON.stringify(values[13]))
      mismatched.push(`${s.entry.id}: complete/chapter_files differ (kept a newer app write?)`);
  }
  console.log(mismatched.length ? `verify: ${mismatched.length} differ\n  ${mismatched.join("\n  ")}` : `verify: all ${sources.length} books match their files`);
} finally {
  await pool.end();
}
