import type { DrillItem } from "@/lib/context/manager";
import { liveAttempts, type AttemptAnswer, type AttemptRow } from "./attempt";
import * as api from "./client";

export type { Announcement, ClassNote, ClassSpace, Doubt as DoubtRow, JoinedClass, LearnSummary as Summary, MyAssignment, ProgressRecord as ProgressRow } from "./client";

async function safe<T>(run: () => Promise<T>): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await run();
    } catch (e) {
      if (e instanceof api.ApiError && e.status < 500) return null;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 4000));
    }
  }
  return null;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

export function later(key: string, ms: number, run: () => void) {
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      run();
    }, ms),
  );
}

export function cancelLater(key: string) {
  clearTimeout(timers.get(key));
  timers.delete(key);
}

const furthestSeen = new Map<string, number>();
const finishedSeen = new Set<string>();

export function recordProgress(bookId: string, chapter: number, furthest: number, finished: boolean) {
  const key = `${bookId}:${chapter}`;
  const grew = furthest > (furthestSeen.get(key) ?? 0) || (finished && !finishedSeen.has(key));
  if (!grew) return;
  if (finished) finishedSeen.add(key);
  furthestSeen.set(key, Math.max(furthestSeen.get(key) ?? 0, furthest));
  later(`progress:${key}`, 1500, () => {
    void safe(() => api.saveProgress({ bookId, chapter, furthest: furthestSeen.get(key) ?? furthest, finished: finishedSeen.has(key) }));
  });
}

export function recordTeachDone(bookId: string, chapter: number, unitId: string) {
  void safe(() => api.markTeachDone({ bookId, chapter, unitId }));
}

export async function createAttempt(a: { bookId: string; chapter?: number; kind: "quiz" | "test"; items: api.TestItem[] }): Promise<string | null> {
  return (await safe(() => api.startTest(a)))?.id ?? null;
}

export function updateAttempt(id: string, patch: { answers: AttemptAnswer[]; status: "in_progress" | "done"; score: number; total: number }) {
  return safe(() => api.updateTest(id, patch));
}

export async function createDoubt(d: { bookId: string; chapter: number; source: "lesson" | "test"; question: string }): Promise<string | null> {
  return (await safe(() => api.addDoubt({ ...d, question: d.question.slice(0, 1000) })))?.id ?? null;
}

export async function answerDoubt(id: Promise<string | null>, answer: string) {
  const target = await id;
  if (target) await safe(() => api.answerDoubt(target, answer.slice(0, 4000)));
}

export function toAttempt(t: api.TestAttempt): AttemptRow {
  return {
    id: t.id,
    bookId: t.bookId,
    chapter: t.chapter,
    kind: t.kind,
    status: t.status,
    items: Array.isArray(t.items) ? (t.items as DrillItem[]) : [],
    answers: Array.isArray(t.answers) ? (t.answers as AttemptAnswer[]) : [],
    score: t.score ?? 0,
    total: t.total ?? 0,
    startedAt: t.startedAt,
    finishedAt: t.finishedAt,
  };
}

export async function inProgressAttempts(bookId?: string): Promise<AttemptRow[] | null> {
  const [open, done] = await Promise.all([safe(() => api.listTests({ status: "in_progress", bookId })), safe(() => api.listTests({ status: "done", bookId }))]);
  if (!open) return null;
  const rows = open.map(toAttempt).filter((t) => t.status === "in_progress" && t.items.length > 0);
  return liveAttempts(rows, (done ?? []).map(toAttempt));
}

export const bookTests = (bookId: string) => safe(() => api.listTests({ bookId }));

export const learnSummary = (bookId?: string) => safe(() => api.getSummary(bookId));
export const fetchJoinedClasses = () => safe(api.listMyClasses);
export const fetchHomework = () => safe(api.myAssignments);
export const fetchClassSpace = (classId: string) => safe(() => api.getClassSpace(classId));
