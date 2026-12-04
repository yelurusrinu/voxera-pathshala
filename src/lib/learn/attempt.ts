import type { CheckResult, Drill, DrillItem } from "@/lib/context/manager";
import { DRILL_NAME } from "@/lib/study";
import type { TestItem } from "./client";

export interface AttemptAnswer {
  a: string | null;
  r: CheckResult | null;
}

export interface AttemptRow {
  id: string;
  bookId: string;
  chapter: number | null;
  kind: "quiz" | "test";
  status: "in_progress" | "done" | "abandoned";
  items: DrillItem[];
  answers: AttemptAnswer[];
  score: number;
  total: number;
  startedAt: string;
  finishedAt?: string | null;
}

export const trackable = (d: Drill) => d.kind === "quiz" || d.kind === "test";

export const chapterNumber = (book: { ncert?: { chapterFiles: number[] } }, index: number) => book.ncert?.chapterFiles?.[index] ?? index + 1;

type Files = { ncert?: { chapterFiles: number[] } };

export const chapterIndex = (book: Files, number: number) => {
  const at = book.ncert?.chapterFiles?.indexOf(number) ?? -1;
  return at >= 0 ? at : Math.max(0, number - 1);
};

export const itemsToNumbers = (items: DrillItem[], book: Files): TestItem[] =>
  items.map((it) => ({
    ...it,
    q: it.q ?? it.idea,
    idea: it.idea,
    chapter: chapterNumber(book, it.chapter),
    ...(it.options && it.correct !== undefined ? { answer: it.options[it.correct] } : {}),
  }));

type StoredItem = Partial<Omit<DrillItem, "idea">> & { chapter: number; idea?: string | null; answer?: unknown };

export const itemsToIndexes = (items: StoredItem[], book: Files): DrillItem[] =>
  items.map((it) => {
    const correct = it.correct ?? (it.options && typeof it.answer === "string" ? it.options.indexOf(it.answer) : -1);
    return {
      ...it,
      idea: it.idea ?? it.q ?? "",
      chapter: chapterIndex(book, it.chapter),
      ...(it.options && correct >= 0 ? { correct } : {}),
    };
  });

export const packAnswers = (d: Drill): AttemptAnswer[] => d.items.map((_, i) => ({ a: d.answers?.[i] ?? null, r: d.results?.[i] ?? null }));

export const scoreOf = (d: Drill) => (d.results ?? []).filter((r) => r === "understood").length;

export const finishedDrill = (d: Drill) =>
  d.items.length > 0 && d.next >= d.items.length && d.items.every((_, i) => (d.results?.[i] ?? null) !== null);

export const wrongIndexes = (d: Drill) => d.items.flatMap((_, i) => (d.results?.[i] && d.results[i] !== "understood" ? [i] : []));

export function drillFromAttempt(row: AttemptRow, book: Files = {}): Drill | null {
  if (!row.items.length) return null;
  const items = itemsToIndexes(row.items, book);
  const results = row.items.map((_, i) => row.answers[i]?.r ?? null);
  const answers = row.items.map((_, i) => (results[i] ? (row.answers[i]?.a ?? null) : null));
  const open = results.findIndex((r) => r === null);
  return {
    kind: row.kind,
    items,
    next: open < 0 ? items.length : open,
    results,
    answers,
    title: row.kind === "test" ? "Whole-book test" : `Quiz: ${items[0]?.idea ?? "this lesson"}`,
  };
}

export function resumeNote(d: Drill): string {
  const item = d.items[d.next];
  const name = DRILL_NAME[d.kind];
  const none = "Do not call any tool.";
  return item?.q
    ? `Continue the ${name} now. Say only this, in the listener's language, and stop: "Welcome back. Question ${d.next + 1} of ${d.items.length}: ${item.q}" Do not explain or answer it yourself, do not read out answer choices. ${none}`
    : `Continue the ${name} now: ask one short question about the lesson, in the listener's language, and stop. ${none}`;
}

export function testDoubtNote(d: Drill): string {
  const item = d.items[d.next];
  const where = item?.q ? ` The current question is: "${item.q}".` : "";
  return `The learner is in the middle of a ${DRILL_NAME[d.kind]} and asks a doubt.${where} Explain the idea behind their doubt in two or three simple sentences with one everyday example. Do NOT say, hint at or confirm the answer to the current question. Then tell them to go on with the question. Do not call any tool.`;
}

export const resumeLabel = (row: AttemptRow, title?: string) => {
  const done = row.answers.filter((a) => a?.r).length;
  return `${row.kind === "test" ? "Whole-book test" : (title ?? "Lesson quiz")} · ${done} of ${row.items.length} answered`;
};

type Done = { bookId: string; chapter: number | null; startedAt: string; finishedAt?: string | null };
type Open = Done & { answers?: ({ r?: unknown } | null)[] };

const STALE_MS = 24 * 60 * 60 * 1000;

export function liveAttempts<T extends Open>(open: T[], done: Done[], now = Date.now()): T[] {
  const seen = new Set<string>();
  return [...open]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .filter((t) => {
      const key = `${t.bookId}:${t.chapter ?? "book"}`;
      if (seen.has(key)) return false;
      seen.add(key);
      const empty = !(t.answers ?? []).some((a) => a && a.r);
      if (empty && now - Date.parse(t.startedAt) > STALE_MS) return false;
      return !done.some((d) => d.bookId === t.bookId && d.chapter === t.chapter && (d.startedAt >= t.startedAt || (d.finishedAt ?? d.startedAt) >= t.startedAt));
    });
}
