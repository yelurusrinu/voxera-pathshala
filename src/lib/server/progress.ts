import type { AssignmentKind } from "./classRules";

export interface StateRow {
  userId: string;
  key: string;
  value: unknown;
  updatedAt: Date | string;
}

export interface AssignmentRef {
  id: string;
  bookId: string;
  lesson: number;
  kind: AssignmentKind;
  unitId: string | null;
}

export interface MemberRef {
  id: string;
  name: string;
  grade: number | null;
}

export interface Cell {
  done: boolean;
  score?: number;
}

export interface ClassDoubt {
  text: string;
  bookId: string;
  lesson: number;
  students: number;
}

export interface WeakTopic {
  bookId: string;
  lesson: number;
  average: number;
  students: number;
}

export interface ClassProgress {
  students: (MemberRef & { lastActive: string | null })[];
  cells: Record<string, Record<string, Cell>>;
  doubts: ClassDoubt[];
  weakTopics: WeakTopic[];
}

const BOOK_ID = /^[A-Za-z0-9_.-]{1,120}$/;
const STATS = "voxera:stats";

// The only keys a teacher's view may read. Personal notes (voxera:mynotes:*) are never among them.
export function progressKeys(bookIds: Iterable<string>): string[] {
  const keys = new Set([STATS]);
  for (const id of bookIds) {
    if (!BOOK_ID.test(id)) continue;
    keys.add(`voxera:context:${id}`);
    keys.add(`voxera:teach-done:${id}`);
  }
  return [...keys];
}

export function isProgressKey(key: string): boolean {
  if (key === STATS) return true;
  const m = /^voxera:(context|teach-done):(.+)$/.exec(key);
  return !!m && BOOK_ID.test(m[2]);
}

type Result = "understood" | "partly" | "revise" | null;
interface Quiz {
  at: number;
  score: number;
  total: number;
}
interface BookState {
  quizzes: Map<number, Quiz>;
  doubts: { text: string; lesson: number; at: number }[];
  teachDone: Record<string, unknown>;
}
interface StudentState {
  chapterFiles: Record<string, number[]>;
  finished: Record<string, number>;
  books: Map<string, BookState>;
  lastActive: number | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function keepLatest(map: Map<number, Quiz>, lesson: number, quiz: Quiz) {
  if (quiz.total <= 0) return;
  const prev = map.get(lesson);
  if (!prev || quiz.at >= prev.at) map.set(lesson, quiz);
}

// Context rows store chapter indexes; classes use the NCERT chapter number (contracts v4).
function readContext(value: unknown, book: BookState, files: number[] | undefined) {
  const chapterNumber = (index: number | null) => (index === null ? null : (files?.[index] ?? index + 1));
  if (!isObj(value)) return;
  for (const test of Array.isArray(value.tests) ? value.tests : []) {
    if (!isObj(test) || !Array.isArray(test.lessons)) continue;
    const at = num(test.at) ?? 0;
    for (const l of test.lessons) {
      if (!isObj(l)) continue;
      const lesson = chapterNumber(num(l.chapter));
      const score = num(l.score);
      const total = num(l.total);
      if (lesson !== null && score !== null && total !== null) keepLatest(book.quizzes, lesson, { at, score, total });
    }
  }
  const drill = value.drill;
  if (isObj(drill) && drill.kind === "quiz" && Array.isArray(drill.items) && Array.isArray(drill.results)) {
    const results = drill.results as Result[];
    const byLesson = new Map<number, Quiz>();
    const at = num(drill.run) ?? 0;
    drill.items.forEach((item, i) => {
      const lesson = isObj(item) ? chapterNumber(num(item.chapter)) : null;
      const r = results[i];
      if (lesson === null || !r) return;
      const q = byLesson.get(lesson) ?? { at, score: 0, total: 0 };
      q.total += 1;
      if (r === "understood") q.score += 1;
      byLesson.set(lesson, q);
    });
    for (const [lesson, q] of byLesson) keepLatest(book.quizzes, lesson, q);
  }
  for (const d of Array.isArray(value.doubts) ? value.doubts : []) {
    if (!isObj(d) || typeof d.text !== "string") continue;
    const lesson = chapterNumber(num(d.chapter));
    if (lesson !== null) book.doubts.push({ text: d.text, lesson, at: num(d.at) ?? 0 });
  }
}

export function studentState(rows: StateRow[], chapterFiles: Record<string, number[]> = {}): StudentState {
  const state: StudentState = { chapterFiles, finished: {}, books: new Map(), lastActive: null };
  const book = (id: string) => {
    let b = state.books.get(id);
    if (!b) state.books.set(id, (b = { quizzes: new Map(), doubts: [], teachDone: {} }));
    return b;
  };
  for (const row of rows) {
    if (!isProgressKey(row.key)) continue;
    const at = new Date(row.updatedAt).getTime();
    if (Number.isFinite(at)) state.lastActive = Math.max(state.lastActive ?? 0, at);
    if (row.key === STATS) {
      const finished = isObj(row.value) ? row.value.finished : null;
      if (isObj(finished)) for (const [id, n] of Object.entries(finished)) if (num(n) !== null) state.finished[id] = n as number;
      continue;
    }
    const [, kind, id] = /^voxera:(context|teach-done):(.+)$/.exec(row.key)!;
    if (kind === "context") readContext(row.value, book(id), chapterFiles[id]);
    else if (isObj(row.value)) book(id).teachDone = row.value;
  }
  return state;
}

export function cellFor(state: StudentState, a: AssignmentRef): Cell {
  const book = state.books.get(a.bookId);
  const quiz = book?.quizzes.get(a.lesson);
  const score = quiz ? Math.round((quiz.score / quiz.total) * 100) : undefined;
  let done = false;
  if (a.kind === "read") {
    const files = state.chapterFiles[a.bookId];
    const index = files ? files.indexOf(a.lesson) : a.lesson - 1;
    done = index >= 0 && index < (state.finished[a.bookId] ?? 0);
  }
  else if (a.kind === "quiz") done = score !== undefined;
  else {
    const units = book?.teachDone[String(a.lesson)];
    const list = Array.isArray(units) ? units.filter((u): u is string => typeof u === "string") : [];
    done = a.unitId ? list.includes(a.unitId) : list.length > 0;
  }
  return score === undefined ? { done } : { done, score };
}

export function scrubDoubt(text: string): string {
  return text
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\S+@\S+\.\S+/g, "[email]")
    .replace(/(?:\+?\d[\d\s-]{6,}\d)/g, "[number]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

export const WEAK_BELOW = 60;

export function deriveProgress(
  assignments: AssignmentRef[],
  members: MemberRef[],
  rows: StateRow[],
  chapterFiles: Record<string, number[]> = {},
): ClassProgress {
  const byUser = new Map<string, StateRow[]>();
  for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
  const books = new Set(assignments.map((a) => a.bookId));
  const lessons = new Set(assignments.map((a) => `${a.bookId}#${a.lesson}`));

  const cells: ClassProgress["cells"] = {};
  const doubtMap = new Map<string, ClassDoubt & { users: Set<string>; at: number }>();
  const scoreMap = new Map<string, { bookId: string; lesson: number; scores: number[] }>();
  const students = members.map((m) => {
    const state = studentState(byUser.get(m.id) ?? [], chapterFiles);
    cells[m.id] = Object.fromEntries(assignments.map((a) => [a.id, cellFor(state, a)]));
    for (const [bookId, book] of state.books) {
      if (!books.has(bookId)) continue;
      for (const d of book.doubts) {
        const text = scrubDoubt(d.text);
        if (!text) continue;
        const key = `${bookId}#${d.lesson}#${text.toLowerCase()}`;
        const entry = doubtMap.get(key) ?? { text, bookId, lesson: d.lesson, students: 0, users: new Set<string>(), at: 0 };
        entry.users.add(m.id);
        entry.at = Math.max(entry.at, d.at);
        doubtMap.set(key, entry);
      }
      for (const [lesson, q] of book.quizzes) {
        const key = `${bookId}#${lesson}`;
        if (!lessons.has(key)) continue;
        const entry = scoreMap.get(key) ?? { bookId, lesson, scores: [] };
        entry.scores.push((q.score / q.total) * 100);
        scoreMap.set(key, entry);
      }
    }
    return { ...m, lastActive: state.lastActive ? new Date(state.lastActive).toISOString() : null };
  });

  const doubts = [...doubtMap.values()]
    .map((d) => ({ ...d, students: d.users.size }))
    .sort((a, b) => b.students - a.students || b.at - a.at)
    .slice(0, 12)
    .map(({ text, bookId, lesson, students: n }) => ({ text, bookId, lesson, students: n }));

  const weakTopics = [...scoreMap.values()]
    .map(({ bookId, lesson, scores }) => ({
      bookId,
      lesson,
      average: Math.round(scores.reduce((s, x) => s + x, 0) / scores.length),
      students: scores.filter((s) => s < WEAK_BELOW).length,
    }))
    .filter((t) => t.average < WEAK_BELOW)
    .sort((a, b) => a.average - b.average)
    .slice(0, 8);

  return { students, cells, doubts, weakTopics };
}
