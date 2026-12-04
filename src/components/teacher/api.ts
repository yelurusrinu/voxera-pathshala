export const RESEND_HREF = "/teacher/login";

export interface TeacherClass {
  id: string;
  name: string;
  grade: number;
  subject: string | null;
  code: string;
  archived: boolean;
  createdAt: string;
  endsOn: string | null;
  students: number;
  bookIds: string[];
}

export interface Assignment {
  id: string;
  bookId: string;
  lesson: number;
  kind: "read" | "teach" | "quiz";
  unitId: string | null;
  title: string;
  dueAt: string | null;
  createdAt: string;
}

export interface Student {
  id: string;
  name: string;
  grade: number | null;
  joinedAt?: string;
  usernameOnly: boolean;
}

export interface Cell {
  done: boolean;
  score?: number;
  attempts: number;
}

export interface Doubt {
  id: string;
  text: string;
  answer: string | null;
  bookId: string;
  lesson: number;
  studentId: string | null;
  studentName: string;
  source: string;
  createdAt: string | null;
}

export interface Progress {
  students: (Student & { lastActive: string | null })[];
  cells: Record<string, Record<string, Cell>>;
  doubts: Doubt[];
  weakTopics: { bookId: string; lesson: number; average: number; students: number }[];
}

export interface ClassNote {
  id: string;
  bookId: string;
  lesson: number;
  text: string;
  updatedAt: string;
}

export interface Announcement {
  id: string;
  text: string;
  createdAt: string;
}

export interface AnswerRow {
  question: string;
  given: string | null;
  correct: string | null;
  right: boolean | null;
}

export interface TestAttempt {
  id: string;
  bookId: string;
  chapter: number | null;
  kind: string;
  status: string;
  score: number | null;
  total: number | null;
  finishedAt: string | null;
  startedAt: string | null;
  rows: AnswerRow[];
}

export interface ChapterProgress {
  bookId: string;
  chapter: number;
  furthest: number;
  finished: boolean;
  updatedAt: string | null;
}

export interface TeachDone {
  bookId: string;
  chapter: number;
  unitId: string;
  doneAt: string | null;
}

export interface StudentDetail {
  student: Student;
  teachDone: TeachDone[];
  progress: ChapterProgress[];
  tests: TestAttempt[];
  doubts: Doubt[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = "",
  ) {
    super(message);
  }
}

export type Access = "blocked" | "unverified" | null;

export function accessProblem(err: unknown): Access {
  if (!(err instanceof ApiError) || err.status !== 403) return null;
  if (err.code === "blocked") return "blocked";
  if (err.code === "unverified") return "unverified";
  return null;
}

export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers: init?.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as (T & { error?: string; code?: string }) | null;
  if (!res.ok) {
    const message = data?.code === "ended" ? "This class has ended. Reopen it to make changes." : (data?.error ?? "Something went wrong. Please try again.");
    throw new ApiError(res.status, message, data?.code ?? "");
  }
  return data as T;
}

export const errorText = (err: unknown) => (err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.");

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const rec = (v: unknown): Raw => (v && typeof v === "object" ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(rec) : []);

export function toClass(raw: Raw): TeacherClass {
  const ids = raw.books;
  return {
    id: str(raw.id),
    name: str(raw.name),
    grade: num(raw.grade) ?? 0,
    subject: str(raw.subject) || null,
    code: str(raw.code),
    archived: raw.archived === true,
    createdAt: str(raw.createdAt),
    endsOn: str(raw.endsOn) || null,
    students: num(raw.studentCount) ?? 0,
    bookIds: Array.isArray(ids) ? ids.filter((b): b is string => typeof b === "string") : [],
  };
}

export function toStudent(raw: Raw): Student {
  return {
    id: str(raw.id),
    name: str(raw.name),
    grade: num(raw.grade),
    joinedAt: str(raw.joinedAt) || undefined,
    usernameOnly: raw.hasEmail === false,
  };
}

export function toDoubt(raw: Raw): Doubt {
  return {
    id: str(raw.id),
    text: str(raw.question),
    answer: str(raw.answer) || null,
    bookId: str(raw.bookId),
    lesson: num(raw.chapter) ?? 0,
    studentId: str(raw.studentId) || null,
    studentName: str(raw.studentName),
    source: str(raw.source),
    createdAt: str(raw.createdAt) || null,
  };
}

const optionText = (item: Raw, v: unknown): string | null => {
  if (v === null || v === undefined || v === "") return null;
  const options = Array.isArray(item.options) ? item.options : null;
  return typeof v === "number" && options && typeof options[v] === "string" ? (options[v] as string) : String(v);
};

function toRows(items: unknown, answers: unknown): AnswerRow[] {
  const given = list(answers);
  return list(items).map((item, i) => {
    const a = given[i] ?? {};
    const hasOptions = Array.isArray(item.options);
    const hasKey = item.answer !== undefined && item.answer !== null;
    let right: boolean | null = null;
    if (hasOptions && hasKey && a.a !== null && a.a !== undefined) right = String(a.a) === String(item.answer);
    else if (a.r === "understood") right = true;
    else if (a.r === "partly" || a.r === "revise") right = false;
    return { question: str(item.q), given: optionText(item, a.a), correct: hasKey ? optionText(item, item.answer) : null, right };
  });
}

export function toTest(raw: Raw): TestAttempt {
  return {
    id: str(raw.id),
    bookId: str(raw.bookId),
    chapter: num(raw.chapter),
    kind: str(raw.kind),
    status: str(raw.status),
    score: num(raw.score),
    total: num(raw.total),
    finishedAt: str(raw.finishedAt) || null,
    startedAt: str(raw.startedAt) || null,
    rows: toRows(raw.items, raw.answers),
  };
}

const classBase = (id: string) => `/api/classes/${encodeURIComponent(id)}`;

export async function fetchClasses(): Promise<TeacherClass[]> {
  const d = await api<{ teaching: Raw[] }>("/api/classes");
  return (d.teaching ?? []).map(toClass);
}

export async function createClass(body: { name: string; grade: number; subject: string; bookIds: string[] }): Promise<TeacherClass> {
  const d = await api<{ class: Raw }>("/api/classes", { method: "POST", body });
  return toClass(d.class);
}

export async function fetchClass(id: string): Promise<{ class: TeacherClass; students: Student[]; assignments: Assignment[] }> {
  const d = await api<{ class: Raw; students?: Raw[]; assignments?: Assignment[] }>(classBase(id));
  const cls = toClass(d.class);
  const students = (d.students ?? []).map(toStudent);
  return { class: { ...cls, students: students.length || cls.students }, students, assignments: d.assignments ?? [] };
}

export async function patchClass(id: string, body: { name?: string; archived?: boolean; endsOn?: string | null; bookIds?: string[] }): Promise<TeacherClass> {
  const d = await api<{ class: Raw }>(classBase(id), { method: "PATCH", body });
  return toClass(d.class);
}

export async function fetchProgress(id: string): Promise<Progress> {
  const d = await api<Raw>(`${classBase(id)}/progress`);
  const cells: Progress["cells"] = {};
  for (const [sid, row] of Object.entries(rec(d.cells))) {
    cells[sid] = {};
    for (const [aid, c] of Object.entries(rec(row))) {
      const cell = rec(c);
      cells[sid][aid] = { done: cell.done === true, score: num(cell.score) ?? undefined, attempts: num(cell.attempts) ?? 0 };
    }
  }
  return {
    students: list(d.students).map((s) => ({ ...toStudent(s), lastActive: str(s.lastActive) || null })),
    cells,
    doubts: list(d.doubts).map(toDoubt),
    weakTopics: list(d.weakTopics).map((t) => ({ bookId: str(t.bookId), lesson: num(t.lesson) ?? 0, average: num(t.average) ?? 0, students: num(t.students) ?? 0 })),
  };
}

export async function fetchStudent(classId: string, userId: string): Promise<StudentDetail> {
  const d = await api<Raw>(`${classBase(classId)}/students/${encodeURIComponent(userId)}`);
  return {
    student: toStudent(rec(d.student)),
    progress: list(d.progress).map((p) => ({
      bookId: str(p.bookId),
      chapter: num(p.chapter) ?? 0,
      furthest: num(p.furthest) ?? 0,
      finished: p.finished === true,
      updatedAt: str(p.updatedAt) || null,
    })),
    tests: list(d.tests).map(toTest),
    doubts: list(d.doubts).map(toDoubt),
    teachDone: list(d.teachDone).map((t) => ({ bookId: str(t.bookId), chapter: num(t.chapter) ?? 0, unitId: str(t.unitId), doneAt: str(t.doneAt) || null })),
  };
}

export const removeStudent = (classId: string, userId: string) => api<void>(`${classBase(classId)}/members/${encodeURIComponent(userId)}`, { method: "DELETE" });

export async function resetPassword(classId: string, userId: string): Promise<string> {
  const d = await api<{ password: string }>(`${classBase(classId)}/members/${encodeURIComponent(userId)}/password`, { method: "POST" });
  return d.password;
}

export const addAssignment = (classId: string, body: Record<string, unknown>) => api(`${classBase(classId)}/assignments`, { method: "POST", body });
export const deleteAssignment = (classId: string, id: string) => api<void>(`${classBase(classId)}/assignments?id=${encodeURIComponent(id)}`, { method: "DELETE" });

export const notesBase = (classId: string) => `${classBase(classId)}/notes`;

export async function fetchAnnouncements(classId: string): Promise<Announcement[]> {
  const d = await api<{ announcements: Announcement[] }>(`${classBase(classId)}/announcements`);
  return d.announcements;
}

export async function postAnnouncement(classId: string, text: string): Promise<Announcement> {
  const d = await api<{ announcement: Announcement }>(`${classBase(classId)}/announcements`, { method: "POST", body: { text } });
  return d.announcement;
}

export const deleteAnnouncement = (classId: string, id: string) => api<void>(`${classBase(classId)}/announcements?id=${encodeURIComponent(id)}`, { method: "DELETE" });
