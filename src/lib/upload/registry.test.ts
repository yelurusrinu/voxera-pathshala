import { describe, expect, it } from "vitest";
import type { Tx } from "@/lib/server/db";
import { entryToRow, gradeNumber, joinChapters, mergeChapters, numberedChapters, rowToEntry, splitChapters, type BookRow, type ChapterRow } from "./bookRows";
import { canSee, saveBook, type UploadEntry } from "./registry";
import { toMarkedText } from "./text";

const ncert: UploadEntry = {
  id: "ncert-jesc1",
  title: "Science · Class 10",
  author: "NCERT",
  language: "English",
  lang: "en",
  addedAt: "2026-12-04T10:00:00.000Z",
  source: "upload",
  kind: "textbook",
  ncert: "jesc1",
  subject: "Science",
  grade: "Class 10",
  complete: true,
  chapterFiles: [1, 3],
};

const upload: UploadEntry = { id: "my-book-abc123", title: "My Book", author: "Me", language: "Telugu", lang: "te", addedAt: ncert.addedAt, source: "upload", owner: "u1" };

const text = toMarkedText([
  { title: "Light", paragraphs: ["Light travels in straight lines.", "# not a heading"] },
  { title: "Acids", paragraphs: ["Acids taste sour."] },
]);

interface Call {
  sql: string;
  values: unknown[];
}

function fakeTx(script: { held?: { owner: string | null; complete: boolean }; old?: ChapterRow[]; conflict?: boolean } = {}) {
  const calls: Call[] = [];
  const tx = (async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    if (sql.includes("returning id")) return script.conflict ? [] : [{ id: values[0] }];
    if (sql.includes("for update")) return script.held ? [script.held] : [];
    if (sql.startsWith("select n, number")) return script.old ?? [];
    return [];
  }) as Tx;
  const inserted = () => {
    const c = calls.find((x) => x.sql.startsWith("insert into chapters"));
    return c ? (c.values[1] as number[]).map((n, i) => ({ n, number: (c.values[2] as number[])[i], title: (c.values[3] as string[])[i] })) : [];
  };
  return { tx, calls, inserted };
}

describe("chapter split", () => {
  it("round-trips marked text exactly", () => {
    const parts = splitChapters(text);
    expect(parts.map((p) => p.title)).toEqual(["Light", "Acids"]);
    expect(joinChapters(parts)).toBe(text);
  });

  it("keeps text before the first heading as an untitled chapter", () => {
    const raw = "Preface line\n\n# One\n\nBody\n";
    expect(splitChapters(raw)[0]).toEqual({ title: null, text: "Preface line\n" });
    expect(joinChapters(splitChapters(raw))).toBe(raw);
  });

  it("numbers NCERT chapters by their chapter files and uploads by position", () => {
    expect(numberedChapters(ncert, splitChapters(text)).map((c) => c.number)).toEqual([1, 3]);
    expect(numberedChapters(upload, splitChapters(text)).map((c) => c.number)).toEqual([1, 2]);
  });

  it("merges a partial import by chapter number without losing old chapters", () => {
    const old: ChapterRow[] = [1, 2, 3].map((number, n) => ({ n, number, title: `old ${number}`, text: "" }));
    const fresh: ChapterRow[] = [{ n: 0, number: 2, title: "new 2", text: "" }];
    expect(mergeChapters(old, fresh).map((c) => [c.n, c.number, c.title])).toEqual([
      [0, 1, "old 1"],
      [1, 2, "new 2"],
      [2, 3, "old 3"],
    ]);
  });
});

describe("row mapping", () => {
  it("maps an NCERT entry to a row and back", () => {
    const row = entryToRow(ncert, numberedChapters(ncert, splitChapters(text)));
    expect(row).toMatchObject({ ncert_code: "jesc1", grade: 10, medium: "English", kind: "textbook", owner: null, chapters: 2, chapter_files: [1, 3], source: "ncert" });
    const back = rowToEntry({ ...row, updated_at: ncert.addedAt } as BookRow);
    expect(back).toEqual({ ...ncert, updatedAt: ncert.addedAt });
  });

  it("keeps a private upload private", () => {
    const row = entryToRow(upload, []);
    expect(row).toMatchObject({ ncert_code: null, owner: "u1", source: "upload", kind: "story", chapter_files: null, grade: null });
    const back = rowToEntry({ ...row, updated_at: upload.addedAt } as BookRow);
    expect(canSee(back, "u1")).toBe(true);
    expect(canSee(back, "u2")).toBe(false);
    expect(canSee(back, null)).toBe(false);
  });

  it("reads grades", () => {
    expect(gradeNumber("Class 7")).toBe(7);
    expect(gradeNumber("Class 13")).toBeNull();
    expect(gradeNumber(undefined)).toBeNull();
  });
});

describe("saveBook", () => {
  it("inserts an upload without overwriting a taken id", async () => {
    const ok = fakeTx();
    await saveBook(ok.tx, upload, text);
    expect(ok.calls[0].sql).toContain("on conflict (id) do nothing returning id");
    expect(ok.inserted().map((c) => c.title)).toEqual(["Light", "Acids"]);

    const taken = fakeTx({ conflict: true });
    await expect(saveBook(taken.tx, upload, text)).rejects.toThrow(/taken/);
    expect(taken.inserted()).toEqual([]);
  });

  it("refuses an upload with no owner", async () => {
    await expect(saveBook(fakeTx().tx, { ...upload, owner: undefined }, text)).rejects.toThrow(/owner/);
  });

  it("locks the NCERT row and replaces chapters on a complete import", async () => {
    const f = fakeTx({ held: { owner: null, complete: false } });
    const saved = await saveBook(f.tx, ncert, text);
    expect(f.calls.some((c) => c.sql.includes("for update"))).toBe(true);
    expect(f.calls.some((c) => c.sql.startsWith("select n, number"))).toBe(false);
    expect(saved).toMatchObject({ complete: true, chapterFiles: [1, 3] });
  });

  it("keeps old chapters and the complete flag when a re-import stops early", async () => {
    const old: ChapterRow[] = [1, 2, 3].map((number, n) => ({ n, number, title: `old ${number}`, text: "x" }));
    const f = fakeTx({ held: { owner: null, complete: true }, old });
    const saved = await saveBook(f.tx, { ...ncert, complete: false, chapterFiles: [2] }, "# new 2\n\nBody\n");
    expect(f.inserted().map((c) => [c.number, c.title])).toEqual([
      [1, "old 1"],
      [2, "new 2"],
      [3, "old 3"],
    ]);
    expect(saved).toMatchObject({ complete: true, chapterFiles: [1, 2, 3] });
  });

  it("never writes over a private book with the same id", async () => {
    const f = fakeTx({ held: { owner: "u1", complete: true } });
    await expect(saveBook(f.tx, ncert, text)).rejects.toThrow(/private/);
    expect(f.inserted()).toEqual([]);
  });

  it("drops NUL characters Postgres cannot store", async () => {
    const f = fakeTx();
    await saveBook(f.tx, upload, "# One\n\nA\u0000B\n");
    const c = f.calls.find((x) => x.sql.startsWith("insert into chapters"));
    expect((c?.values[4] as string[])[0]).toBe("\nAB\n");
  });
});
