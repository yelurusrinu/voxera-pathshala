import type { AttemptRow } from "@/lib/learn/attempt";

export interface OpenAt {
  lesson?: number;
  teach?: string;
  quiz?: boolean;
  resume?: AttemptRow;
}

export function parseDeepLink(search: string): ({ book: string } & OpenAt) | null {
  const q = new URLSearchParams(search);
  const book = q.get("book")?.trim();
  if (!book || book.length > 80) return null;
  const lesson = Number(q.get("lesson"));
  const teach = q.get("teach")?.trim();
  return {
    book,
    ...(Number.isInteger(lesson) && lesson >= 1 && lesson <= 500 ? { lesson } : {}),
    ...(teach && teach.length <= 80 ? { teach } : {}),
  };
}

export interface Assignment {
  id: string;
  classId: string;
  className: string;
  bookId: string;
  lesson: number;
  kind: "read" | "teach" | "quiz";
  unitId?: string;
  title: string;
  dueAt?: string | null;
  done: boolean;
}

export const normalizeCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

const dayStart = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

export interface Due {
  text: string;
  tone: "late" | "soon" | "later" | "none";
}

export function dueLabel(dueAt: string | null | undefined, now: number): Due {
  const at = dueAt ? Date.parse(dueAt) : NaN;
  if (Number.isNaN(at)) return { text: "", tone: "none" };
  const days = Math.round((dayStart(at) - dayStart(now)) / 86_400_000);
  if (days < -1) return { text: `Was due ${-days} days ago`, tone: "late" };
  if (days === -1) return { text: "Was due yesterday", tone: "late" };
  if (days === 0) return { text: "Due today", tone: "soon" };
  if (days === 1) return { text: "Due tomorrow", tone: "soon" };
  if (days <= 6) return { text: `Due in ${days} days`, tone: "later" };
  return { text: `Due ${new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`, tone: "later" };
}

export function sortHomework(list: Assignment[]): Assignment[] {
  const when = (a: Assignment) => (a.dueAt ? Date.parse(a.dueAt) : Infinity);
  return [...list].sort((a, b) => Number(a.done) - Number(b.done) || when(a) - when(b));
}

export const joinErrorText = (status: number): string =>
  status === 404
    ? "We could not find that code. Check it with your teacher and try again."
    : status === 409
      ? "You are already in this class."
      : status === 429
        ? "Too many tries. Please wait a minute and try again."
        : status === 403
          ? "Only students can join a class with a code."
          : status === 400
            ? "Enter the 6 letters and numbers your teacher gave you."
            : status === 401
              ? "Please log in again, then try the code."
              : "Something went wrong. Please try again in a moment.";

const stamp = (iso: string) => Date.parse(iso) || 0;

export const newestAt = (list: { createdAt: string }[]) => list.reduce((m, a) => Math.max(m, stamp(a.createdAt)), 0);

export const hasNewAnnouncement = (list: { createdAt: string }[], seen: number) => newestAt(list) > seen;

export function homeworkSummary(list: Assignment[], now: number): { open: number; due: Due } {
  const open = list.filter((a) => !a.done);
  const next = sortHomework(open).find((a) => a.dueAt);
  return { open: open.length, due: next ? dueLabel(next.dueAt, now) : { text: "", tone: "none" } };
}
