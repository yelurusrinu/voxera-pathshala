import { describe, expect, it } from "vitest";
import { classBooks, emptyRecords, hasRecords, lastActive, scopeSql, recordCell, scopeRecords, type RecordSet } from "./records";

const t = (iso: string) => new Date(iso);
const created = t("2026-12-01T00:00:00Z");
const ref = (kind: "read" | "teach" | "quiz", extra: Partial<{ bookId: string; lesson: number; unitId: string | null }> = {}) => ({
  id: "a1",
  bookId: "ncert-hegp1",
  lesson: 2,
  kind,
  unitId: null,
  createdAt: created,
  ...extra,
});

const records: RecordSet = {
  progress: [
    { bookId: "ncert-hegp1", chapter: 2, finished: true, updatedAt: t("2026-12-02T00:00:00Z") },
    { bookId: "ncert-self", chapter: 1, finished: true, updatedAt: t("2026-12-03T00:00:00Z") },
  ],
  tests: [
    { bookId: "ncert-hegp1", chapter: 2, status: "done", score: 3, total: 10, startedAt: t("2026-11-30T00:00:00Z"), finishedAt: t("2026-11-30T01:00:00Z") },
    { bookId: "ncert-hegp1", chapter: 2, status: "done", score: 6, total: 10, startedAt: t("2026-12-02T00:00:00Z"), finishedAt: t("2026-12-02T01:00:00Z") },
    { bookId: "ncert-hegp1", chapter: 2, status: "done", score: 8, total: 10, startedAt: t("2026-12-03T00:00:00Z"), finishedAt: t("2026-12-03T01:00:00Z") },
    { bookId: "ncert-hegp1", chapter: 2, status: "abandoned", score: 10, total: 10, startedAt: t("2026-12-04T00:00:00Z"), finishedAt: null },
  ],
  teach: [{ bookId: "ncert-hegp1", chapter: 2, unitId: "3", doneAt: t("2026-12-02T00:00:00Z") }],
};

describe("scope", () => {
  it("drops every record outside the class books", () => {
    const scoped = scopeRecords(records, new Set(["ncert-hegp1"]));
    expect(scoped.progress.map((p) => p.bookId)).toEqual(["ncert-hegp1"]);
    expect(hasRecords(scoped, "ncert-self")).toBe(false);
    expect(lastActive(scoped)).toBe(t("2026-12-03T01:00:00Z").getTime());
    expect(hasRecords(scopeRecords(records, new Set()))).toBe(false);
  });
});

describe("assignment done rules", () => {
  it("read is done when the chapter is finished", () => {
    expect(recordCell(records, ref("read")).done).toBe(true);
    expect(recordCell(records, ref("read", { lesson: 3 })).done).toBe(false);
  });

  it("teach is done with any unit, or the named unit", () => {
    expect(recordCell(records, ref("teach")).done).toBe(true);
    expect(recordCell(records, ref("teach", { unitId: "3" })).done).toBe(true);
    expect(recordCell(records, ref("teach", { unitId: "4" })).done).toBe(false);
  });

  it("quiz counts only finished attempts after the homework was set, best score wins, abandoned ignored", () => {
    expect(recordCell(records, ref("quiz"))).toEqual({ done: true, score: 80, attempts: 2 });
    expect(recordCell(records, ref("quiz", { lesson: 5 }))).toEqual({ done: false, attempts: 0 });
    expect(recordCell(emptyRecords(), ref("quiz")).done).toBe(false);
  });
});

describe("teacher scope", () => {
  it("never widens a class's books through homework", () => {
    expect(classBooks({ book_ids: [] })).toEqual([]);
    expect(classBooks({ book_ids: ["ncert-jesc1"] })).toEqual(["ncert-jesc1"]);
  });
  it("teacher reads require rows newer than both joining and the book being added", () => {
    const sql = scopeSql("created_at", true);
    expect(sql).toContain("t.created_at >= greatest(cm.joined_at, cb.added_at)");
    expect(sql).toContain("cm.class_id = $3");
    expect(scopeSql("created_at", false)).toBe("");
  });
});
