import { randomInt } from "node:crypto";
import { findNcertBook, type NcertBook } from "@/lib/ncert/catalog";
import { cleanGrade, MAX_GRADE, MIN_GRADE } from "./profileFields";
import { HttpError } from "./httpError";
import type { CurrentUser } from "./session";

// Must stay identical to the code check in db/app.sql: no 0/O, 1/I/L.
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

export const LIMITS = {
  activeClassesPerTeacher: 50,
  classesPerTeacher: 200,
  studentsPerClass: 200,
  classesPerStudent: 30,
  assignmentsPerClass: 500,
  notesPerClass: 1000,
  noteChars: 4000,
  className: 60,
  subject: 40,
  title: 120,
  unitId: 80,
};

export type AssignmentKind = "read" | "teach" | "quiz";
export const ASSIGNMENT_KINDS: AssignmentKind[] = ["read", "teach", "quiz"];

export function newClassCode(pick: (n: number) => number = randomInt): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++)
    code += CODE_ALPHABET[pick(CODE_ALPHABET.length)];
  return code;
}

export function normalizeCode(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const code = value.toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== CODE_LENGTH) return null;
  return [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

const strip = (v: string) =>
  v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");

export function cleanLine(value: unknown, max: number): string {
  return typeof value === "string"
    ? strip(value).replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

const bad = (message: string) => new HttpError(400, "bad_request", message);

function asObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw bad("Send the details as a JSON object.");
  return body as Record<string, unknown>;
}

export interface ClassInput {
  name: string;
  grade: number;
  subject: string | null;
  bookIds: string[];
}

export const MAX_CLASS_BOOKS = 3;

export function parseBookIds(value: unknown, grade: number): string[] {
  const ids = Array.isArray(value) ? [...new Set(value)] : [];
  if (ids.length < 1 || ids.length > MAX_CLASS_BOOKS)
    throw bad(`Pick 1 to ${MAX_CLASS_BOOKS} books for the class.`);
  for (const id of ids) {
    const book = ncertBookFromId(id);
    if (!book || book.cls !== grade)
      throw bad(`Pick NCERT books for Class ${grade}.`);
  }
  return ids as string[];
}

export function parseClassInput(body: unknown): ClassInput {
  const b = asObject(body);
  const name = cleanLine(b.name, LIMITS.className);
  if (!name) throw bad("Give the class a name, for example “8B Science”.");
  const grade = cleanGrade(b.grade);
  if (grade === null)
    throw bad(`Pick a class from ${MIN_GRADE} to ${MAX_GRADE}.`);
  const bookIds = parseBookIds(b.bookIds, grade);
  const subject =
    cleanLine(b.subject, LIMITS.subject) ||
    ncertBookFromId(bookIds[0])?.subject ||
    null;
  return { name, grade, subject, bookIds };
}

export interface ClassPatch {
  name?: string;
  archived?: boolean;
  endsOn?: string | null;
  bookIds?: unknown;
}

export function parseClassPatch(body: unknown): ClassPatch {
  const b = asObject(body);
  const patch: ClassPatch = {};
  if ("name" in b) {
    const name = cleanLine(b.name, LIMITS.className);
    if (!name) throw bad("The class name cannot be empty.");
    patch.name = name;
  }
  if ("archived" in b) {
    if (typeof b.archived !== "boolean")
      throw bad("Archived must be true or false.");
    patch.archived = b.archived;
  }
  if ("bookIds" in b) patch.bookIds = b.bookIds;
  if ("endsOn" in b) patch.endsOn = parseEndsOn(b.endsOn);
  if (!Object.keys(patch).length) throw bad("Nothing to change.");
  return patch;
}

export function ncertBookFromId(bookId: unknown): NcertBook | undefined {
  return typeof bookId === "string" && bookId.startsWith("ncert-")
    ? findNcertBook(bookId.slice(6))
    : undefined;
}

export function validLesson(
  book: NcertBook,
  lesson: unknown,
): lesson is number {
  return (
    Number.isInteger(lesson) &&
    (lesson as number) >= 1 &&
    (lesson as number) <= book.chapters
  );
}

const KIND_WORD: Record<AssignmentKind, string> = {
  read: "Read Chapter",
  teach: "Worked examples in Chapter",
  quiz: "Quiz on Chapter",
};

export function defaultTitle(
  book: NcertBook,
  lesson: number,
  kind: AssignmentKind,
  chapterTitle?: string,
): string {
  const base = `${KIND_WORD[kind]} ${lesson}`;
  return (
    chapterTitle ? `${base}: ${chapterTitle}` : `${base} (${book.title})`
  ).slice(0, LIMITS.title);
}

function parseDue(value: unknown, now: number): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > 40)
    throw bad("The due date does not look right.");
  const at = new Date(value);
  const year = 365 * 24 * 3600 * 1000;
  if (
    Number.isNaN(at.getTime()) ||
    at.getTime() < now - year ||
    at.getTime() > now + 2 * year
  )
    throw bad("The due date does not look right.");
  return at;
}

function parseUnit(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (
    typeof value !== "string" ||
    value.length > LIMITS.unitId ||
    !/^[\w.:-]+$/.test(value)
  )
    throw bad("That worked example is not recognised.");
  return value;
}

export interface AssignmentInput {
  bookId: string;
  lesson: number;
  kind: AssignmentKind;
  unitId: string | null;
  title: string;
  dueAt: Date | null;
}

export function parseAssignmentInput(
  body: unknown,
  classGrade: number,
  now = Date.now(),
  classBooks: string[] = [],
): AssignmentInput {
  const b = asObject(body);
  const book = ncertBookFromId(b.bookId);
  if (!book || book.cls !== classGrade)
    throw bad(`Pick an NCERT book for Class ${classGrade}.`);
  if (classBooks.length && !classBooks.includes(b.bookId as string))
    throw bad("Pick one of this class's books.");
  if (!validLesson(book, b.lesson))
    throw bad(`Pick a chapter from 1 to ${book.chapters}.`);
  if (!ASSIGNMENT_KINDS.includes(b.kind as AssignmentKind))
    throw bad("Pick read, teach or quiz.");
  const kind = b.kind as AssignmentKind;
  const unitId = kind === "teach" ? parseUnit(b.unitId) : null;
  return {
    bookId: b.bookId as string,
    lesson: b.lesson,
    kind,
    unitId,
    title:
      cleanLine(b.title, LIMITS.title) || defaultTitle(book, b.lesson, kind),
    dueAt: parseDue(b.dueAt, now),
  };
}

export interface AssignmentPatch {
  title?: string;
  dueAt?: Date | null;
}

export function parseAssignmentPatch(
  body: unknown,
  now = Date.now(),
): AssignmentPatch {
  const b = asObject(body);
  const patch: AssignmentPatch = {};
  if ("title" in b) {
    const title = cleanLine(b.title, LIMITS.title);
    if (!title) throw bad("The title cannot be empty.");
    patch.title = title;
  }
  if ("dueAt" in b) patch.dueAt = parseDue(b.dueAt, now);
  if (!Object.keys(patch).length) throw bad("Nothing to change.");
  return patch;
}

export function parseNoteText(value: unknown): string {
  const text = typeof value === "string" ? strip(value).trim() : "";
  if (!text) throw bad("The note is empty.");
  if (text.length > LIMITS.noteChars)
    throw bad(`Keep the note under ${LIMITS.noteChars} characters.`);
  return text;
}

export function parseNoteInput(
  body: unknown,
  classBooks: string[] = [],
): { bookId: string; lesson: number; text: string } {
  const b = asObject(body);
  const book = ncertBookFromId(b.bookId);
  if (!book) throw bad("Pick an NCERT book.");
  if (classBooks.length && !classBooks.includes(b.bookId as string))
    throw bad("Pick one of this class's books.");
  if (!validLesson(book, b.lesson))
    throw bad(`Pick a chapter from 1 to ${book.chapters}.`);
  return {
    bookId: b.bookId as string,
    lesson: b.lesson,
    text: parseNoteText(b.text),
  };
}

export const verificationRequired = () =>
  process.env.REQUIRE_EMAIL_VERIFICATION !== "false";

export function assertTeacher(
  user: Pick<CurrentUser, "role"> &
    Partial<Pick<CurrentUser, "teacherStatus" | "emailVerified">>,
): void {
  if (user.role !== "teacher")
    throw new HttpError(
      403,
      "not_teacher",
      "Only teacher accounts can do this.",
    );
  if (user.emailVerified === false && verificationRequired())
    throw new HttpError(
      403,
      "unverified",
      "Confirm your email first. We sent you a link.",
    );
  if (user.teacherStatus === "blocked")
    throw new HttpError(
      403,
      "blocked",
      "Your teacher account is paused. Please contact the Pathshala team.",
    );
}

export const MAX_ANNOUNCEMENT = 2000;
export const ANNOUNCEMENTS_PER_CLASS = 500;

export function parseAnnouncement(body: unknown): string {
  const raw = asObject(body).text;
  const text = typeof raw === "string" ? strip(raw).trim() : "";
  if (!text) throw bad("The announcement is empty.");
  if (text.length > MAX_ANNOUNCEMENT)
    throw bad(`Keep the announcement under ${MAX_ANNOUNCEMENT} characters.`);
  return text;
}

const READABLE = "abcdefghjkmnpqrstuvwxyz23456789";

export function newPassword(
  pick: (n: number) => number = randomInt,
  length = 10,
): string {
  let out = "";
  for (let i = 0; i < length; i++) out += READABLE[pick(READABLE.length)];
  return out;
}

export function assertStudent(user: Pick<CurrentUser, "role">): void {
  if (user.role !== "student")
    throw new HttpError(
      403,
      "not_student",
      "This is for student accounts. Teachers use Pathshala for Teachers.",
    );
}

// One answer for "missing" and "not yours", so ids cannot be probed for existence.
export const noClass = () =>
  new HttpError(404, "not_found", "We could not find that class.");

export function canManage(
  cls: { teacher_id: string } | null | undefined,
  user: Pick<CurrentUser, "id" | "role">,
): boolean {
  return !!cls && user.role === "teacher" && cls.teacher_id === user.id;
}

export const validId = (id: unknown): id is string =>
  typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);

export function createLimiter(
  max: number,
  windowMs: number,
  now: () => number = Date.now,
) {
  const hits = new Map<string, number[]>();
  return (key: string): boolean => {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((at) => t - at < windowMs);
    if (hits.size > 10_000)
      for (const [k, v] of hits)
        if (!v.some((at) => t - at < windowMs)) hits.delete(k);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(t);
    hits.set(key, recent);
    return true;
  };
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseEndsOn(value: unknown): string | null {
  if (value === null || value === "") return null;
  const m = typeof value === "string" ? DAY.exec(value) : null;
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (
    !m ||
    !d ||
    d.getUTCMonth() !== +m[2] - 1 ||
    d.getUTCDate() !== +m[3] ||
    +m[1] < 2020 ||
    +m[1] > 2100
  )
    throw bad("Pick a real end date, like 2027-03-31.");
  return value as string;
}

export function dayText(
  value: Date | string | null | undefined,
): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

// Must stay identical to ENDED_SQL: a class is still open on its end date.
export function classEnded(
  c: { archived: boolean; ends_on?: Date | string | null },
  today: Date = new Date(),
): boolean {
  const end = dayText(c.ends_on);
  return c.archived || (end !== null && end < dayText(today)!);
}

export const ENDED_SQL =
  "(c.archived or coalesce(c.ends_on < current_date, false))";
