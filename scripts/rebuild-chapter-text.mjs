// Re-cleans NCERT chapter text from the cached PDFs in data/ncert and updates only chapters.text.
// Offline and idempotent; a chapter whose PDF is missing keeps its text.
// Usage: node --env-file-if-exists=.env.local scripts/rebuild-chapter-text.mjs [--only jesc1,jemh1] [--dry-run]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import ts from "typescript";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const onlyAt = args.indexOf("--only");
const only = onlyAt >= 0 ? args[onlyAt + 1].split(",").filter(Boolean) : [];

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL first (it is read from .env.local).");
  process.exit(1);
}

const out = path.join(os.tmpdir(), "voxera-rebuild-chapter-text");
const compiled = new Set();
function compile(file) {
  if (compiled.has(file)) return;
  compiled.add(file);
  const rel = path.relative(path.join(root, "src"), file).replace(/\.ts$/, ".js");
  const target = path.join(out, rel);
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: false },
  }).outputText.replace(/(from\s+["'])(@\/|\.\.?\/)([^"']+)(["'])/g, (_, a, base, spec, q) => {
    const dep = path.join(base === "@/" ? path.join(root, "src") : path.dirname(file), spec) + ".ts";
    compile(dep);
    const rel = path.relative(path.dirname(target), path.join(out, path.relative(path.join(root, "src"), dep).replace(/\.ts$/, ".js")));
    return `${a}${rel.startsWith(".") ? rel : `./${rel}`}${q}`;
  });
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, code);
}
compile(path.join(root, "src/lib/ncert/clean.ts"));
writeFileSync(path.join(out, "package.json"), '{"type":"module"}');
const { bookHeaders, headerCounts, headerTitle, ncertChapter, pageLines } = await import(pathToFileURL(path.join(out, "lib/ncert/clean.js")).href);
const { extractText, getDocumentProxy } = await import("unpdf");

const pdfPages = async (file) =>
  (await extractText(await getDocumentProxy(new Uint8Array(readFileSync(file))), { mergePages: false })).text;
const pdfFile = (code, n) => path.join(root, "data", "ncert", `${code}${String(n).padStart(2, "0")}.pdf`);
const body = (paragraphs) => ["", ...paragraphs.flatMap((p) => [p.replace(/\s+/g, " ").replace(/^#+\s*/, "").trim(), ""])].join("\n");

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
});

const { rows: books } = await pool.query(
  "select id, ncert_code from books where ncert_code is not null and owner is null and ($1::text[] = '{}' or ncert_code = any($1::text[])) order by ncert_code",
  [only],
);
const total = { books: 0, chapters: 0, changed: 0, missing: 0, short: 0 };

for (const book of books) {
  const { rows: chapters } = await pool.query("select n, number, text from chapters where book_id = $1 order by n", [book.id]);
  const raw = [];
  let missing = 0;
  for (const c of chapters) {
    const file = pdfFile(book.ncert_code, c.number);
    if (!existsSync(file)) {
      missing++;
      continue;
    }
    try {
      raw.push({ c, pages: pageLines(await pdfPages(file)) });
    } catch {
      missing++;
    }
  }
  const counts = raw.map((r) => headerCounts(r.pages));
  const common = bookHeaders(counts);
  const updates = [];
  let short = 0;
  raw.forEach((r, i) => {
    const { paragraphs } = ncertChapter(r.pages, `Chapter ${r.c.number}`, { book: common, title: headerTitle(counts[i], common) });
    if (paragraphs.join("").length < 200) {
      short++;
      return;
    }
    const text = body(paragraphs);
    if (text !== r.c.text) updates.push({ n: r.c.n, text });
  });
  if (!dryRun && updates.length) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      for (const u of updates) await client.query("update chapters set text = $3 where book_id = $1 and n = $2", [book.id, u.n, u.text.replaceAll("\0", "")]);
      await client.query("update books set updated_at = now() where id = $1", [book.id]);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  }
  total.books++;
  total.chapters += chapters.length;
  total.changed += updates.length;
  total.missing += missing;
  total.short += short;
  console.log(`${book.ncert_code}: ${chapters.length} chapters, ${updates.length} ${dryRun ? "would change" : "updated"}, ${missing} no PDF, ${short} too short`);
}
console.log(`${dryRun ? "dry run: " : ""}${total.books} books, ${total.chapters} chapters, ${total.changed} changed, ${total.missing} skipped (no PDF), ${total.short} kept (too short)`);
await pool.end();
