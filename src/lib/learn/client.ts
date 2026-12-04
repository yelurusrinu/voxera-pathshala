export type TestKind = "quiz" | "test";
export type TestStatus = "in_progress" | "done" | "abandoned";
export type CheckResult = "understood" | "partly" | "revise";

export interface TestItem {
  q: string;
  options?: string[];
  answer?: string | number | null;
  chapter: number;
  idea?: string | null;
  [extra: string]: unknown;
}

export interface TestAnswer {
  a: string | number | null;
  r: CheckResult | null;
}
export type DoubtSource = "lesson" | "test";
export type AssignmentKind = "read" | "teach" | "quiz";

export interface ProgressRecord {
  bookId: string;
  chapter: number;
  furthest: number;
  finished: boolean;
  updatedAt: string;
}

export interface TestAttemptSummary {
  id: string;
  bookId: string;
  chapter: number | null;
  kind: TestKind;
  status: TestStatus;
  score: number | null;
  total: number | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface TestAttempt extends TestAttemptSummary {
  items: TestItem[];
  answers: TestAnswer[];
}

export interface Doubt {
  id: string;
  bookId: string;
  chapter: number;
  source: DoubtSource;
  question: string;
  answer: string | null;
  createdAt: string;
}

export type NoteType = "important" | "formula" | "doubt" | "exam" | "note";

export interface PersonalNote {
  id: string;
  bookId: string;
  lesson: number;
  page: number | null;
  quote: string | null;
  text: string;
  type: NoteType;
  createdAt: string;
  updatedAt: string;
}

export interface NoteDraft {
  id?: string;
  bookId: string;
  lesson: number;
  page?: number | null;
  quote?: string | null;
  text: string;
  type?: NoteType;
}

export interface LearnSummary {
  progress: ProgressRecord[];
  tests: TestAttemptSummary[];
  doubts: Doubt[];
}

export interface JoinedClass {
  id: string;
  name: string;
  teacherName: string;
  grade: number;
  subject: string | null;
  books: string[];
  archived: boolean;
  endsOn: string | null;
  latestAnnouncementAt: string | null;
}

export interface MyAssignment {
  id: string;
  classId: string;
  className: string;
  bookId: string;
  lesson: number;
  kind: AssignmentKind;
  unitId?: string;
  title: string;
  dueAt?: string;
  done: boolean;
}

export interface Announcement {
  id: string;
  text: string;
  createdAt: string;
}

export interface ClassNote {
  id: string;
  bookId: string;
  lesson: number;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface LessonClassNote {
  id: string;
  className: string;
  teacherName: string;
  text: string;
  updatedAt: string;
}

export interface ClassSpace {
  class: Omit<JoinedClass, "latestAnnouncementAt">;
  assignments: MyAssignment[];
  notes: ClassNote[];
  announcements: Announcement[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
  if (!res.ok) throw new ApiError(res.status, data?.code ?? "server", data?.error ?? "Something went wrong. Please try again.");
  return data as T;
}

const qs = (params: Record<string, string | number | null | undefined>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined) s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : "";
};

export const saveProgress = (p: { bookId: string; chapter: number; furthest: number; finished: boolean }) =>
  call<{ progress: ProgressRecord }>("PUT", "/api/learn/progress", p).then((r) => r.progress);

export const startTest = (t: { bookId: string; chapter?: number | null; kind: TestKind; items: TestItem[] }) => call<{ id: string }>("POST", "/api/learn/tests", t);

export const updateTest = (id: string, patch: { answers?: TestAnswer[]; status?: "in_progress" | "done"; score?: number; total?: number }) =>
  call<{ test: TestAttemptSummary }>("PATCH", `/api/learn/tests/${encodeURIComponent(id)}`, patch).then((r) => r.test);

export const listTests = (filter: { bookId?: string; status?: TestStatus } = {}) =>
  call<{ tests: TestAttempt[] }>("GET", `/api/learn/tests${qs(filter)}`).then((r) => r.tests);

export const getTest = (id: string) => call<{ test: TestAttempt }>("GET", `/api/learn/tests/${encodeURIComponent(id)}`).then((r) => r.test);

export const addDoubt = (d: { bookId: string; chapter: number; source: DoubtSource; question: string; answer?: string | null }) =>
  call<{ doubt: Doubt }>("POST", "/api/learn/doubts", d).then((r) => r.doubt);

export const answerDoubt = (id: string, answer: string) =>
  call<{ doubt: Doubt }>("PATCH", `/api/learn/doubts/${encodeURIComponent(id)}`, { answer }).then((r) => r.doubt);

export const markTeachDone = (t: { bookId: string; chapter: number; unitId: string }) => call<void>("POST", "/api/learn/teach-done", t);

export const getSummary = (bookId?: string) => call<LearnSummary>("GET", `/api/learn/summary${qs({ bookId })}`);

export const listMyClasses = () => call<{ joined: JoinedClass[] }>("GET", "/api/classes").then((r) => r.joined);

export const joinClass = (code: string) => call<{ class: Omit<JoinedClass, "latestAnnouncementAt"> }>("POST", "/api/classes/join", { code }).then((r) => r.class);

export const leaveClass = (classId: string) => call<void>("DELETE", `/api/classes/${encodeURIComponent(classId)}/members/me`);

export const getClassSpace = (classId: string) => call<ClassSpace>("GET", `/api/classes/${encodeURIComponent(classId)}`);

export const listAnnouncements = (classId: string) =>
  call<{ announcements: Announcement[] }>("GET", `/api/classes/${encodeURIComponent(classId)}/announcements`).then((r) => r.announcements);

export const myAssignments = () => call<MyAssignment[]>("GET", "/api/assignments/mine");

export const classNotesFor = (bookId: string, lesson: number) => call<LessonClassNote[]>("GET", `/api/class-notes${qs({ book: bookId, lesson })}`);

export const listNotes = (bookId?: string) => call<{ notes: PersonalNote[] }>("GET", `/api/notes${qs({ bookId })}`).then((r) => r.notes);

export const createNote = (n: NoteDraft) => call<{ note: PersonalNote }>("POST", "/api/notes", n).then((r) => r.note);

export const updateNote = (id: string, patch: Partial<Omit<NoteDraft, "id" | "bookId">>) =>
  call<{ note: PersonalNote }>("PATCH", `/api/notes/${encodeURIComponent(id)}`, patch).then((r) => r.note);

export const deleteNote = (id: string) => call<void>("DELETE", `/api/notes/${encodeURIComponent(id)}`);
