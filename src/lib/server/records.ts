import type { AssignmentRef, Cell } from "./progress";

export interface RecordSet {
  progress: { bookId: string; chapter: number; finished: boolean; updatedAt: Date }[];
  tests: { bookId: string; chapter: number | null; status: "in_progress" | "done" | "abandoned"; score: number | null; total: number | null; startedAt: Date; finishedAt: Date | null }[];
  teach: { bookId: string; chapter: number; unitId: string; doneAt: Date }[];
}

export type RecordCell = Cell & { attempts: number };

export const emptyRecords = (): RecordSet => ({ progress: [], tests: [], teach: [] });

export function inScope<T extends { bookId: string }>(rows: T[], books: ReadonlySet<string>): T[] {
  return rows.filter((r) => books.has(r.bookId));
}

export function scopeRecords(r: RecordSet, books: ReadonlySet<string>): RecordSet {
  return { progress: inScope(r.progress, books), tests: inScope(r.tests, books), teach: inScope(r.teach, books) };
}

export function hasRecords(r: RecordSet, bookId?: string): boolean {
  const match = (row: { bookId: string }) => bookId === undefined || row.bookId === bookId;
  return r.progress.some(match) || r.tests.some(match) || r.teach.some(match);
}

export function recordCell(r: RecordSet, a: AssignmentRef & { createdAt: Date }): RecordCell {
  if (a.kind === "read") {
    const done = r.progress.some((p) => p.bookId === a.bookId && p.chapter === a.lesson && p.finished);
    return { done, attempts: 0 };
  }
  if (a.kind === "teach") {
    const done = r.teach.some((t) => t.bookId === a.bookId && t.chapter === a.lesson && (!a.unitId || t.unitId === a.unitId));
    return { done, attempts: 0 };
  }
  const tries = r.tests.filter(
    (t) => t.bookId === a.bookId && t.chapter === a.lesson && t.status === "done" && t.total && t.finishedAt && t.finishedAt.getTime() >= a.createdAt.getTime(),
  );
  if (!tries.length) return { done: false, attempts: 0 };
  const best = Math.max(...tries.map((t) => Math.round(((t.score ?? 0) / (t.total as number)) * 100)));
  return { done: true, score: best, attempts: tries.length };
}

export function lastActive(r: RecordSet): number | null {
  const times = [
    ...r.progress.map((p) => p.updatedAt.getTime()),
    ...r.tests.filter((t) => t.status !== "abandoned").map((t) => (t.finishedAt ?? t.startedAt).getTime()),
    ...r.teach.map((t) => t.doneAt.getTime()),
  ];
  return times.length ? Math.max(...times) : null;
}

// Only the books the teacher attached; homework never widens what a teacher can see.
export function classBooks(cls: { book_ids?: string[] | null }): string[] {
  return cls.book_ids ?? [];
}

// Teacher reads pass classId: a row counts only if it was made after both the student joined and the book was added to the class.
export function scopeSql(at: string, classId: boolean): string {
  return classId
    ? ` and exists (select 1 from class_members cm join class_books cb on cb.class_id = cm.class_id
         where cm.class_id = $3 and cm.user_id = t.user_id and cb.book_id = t.book_id and t.${at} >= greatest(cm.joined_at, cb.added_at))`
    : "";
}
