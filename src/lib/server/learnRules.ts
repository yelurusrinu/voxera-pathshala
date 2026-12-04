import { HttpError } from "./httpError";

export const LEARN_LIMITS = {
  chapterMax: 999,
  furthestMax: 100_000,
  items: 100,
  itemsBytes: 200_000,
  answersBytes: 100_000,
  question: 1000,
  answer: 4000,
  scoreMax: 1000,
  unitId: 80,
  attemptsPerUser: 5000,
  doubtsPerUser: 10_000,
  progressPerUser: 5000,
  teachDonePerUser: 20_000,
  writesPerMinute: 120,
};

export type TestKind = "quiz" | "test";
export type TestStatus = "in_progress" | "done" | "abandoned";
export type CheckResult = "understood" | "partly" | "revise";
const RESULTS = ["understood", "partly", "revise"];
export type DoubtSource = "lesson" | "test";

const bad = (message: string) => new HttpError(400, "bad_request", message);

function asObject(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw bad("Send the details as a JSON object.");
  return body as Record<string, unknown>;
}

const BOOK_ID = /^[A-Za-z0-9_.-]{1,120}$/;

export function parseBookId(value: unknown): string {
  if (typeof value !== "string" || !BOOK_ID.test(value)) throw bad("Say which book.");
  return value;
}

const wholeIn = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

export function parseChapter(value: unknown): number {
  if (!wholeIn(value, 0, LEARN_LIMITS.chapterMax)) throw bad("Say which chapter.");
  return value;
}

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value) ?? "", "utf8");

function cleanText(value: unknown, max: number, what: string): string {
  const text = typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim() : "";
  if (!text) throw bad(`The ${what} is empty.`);
  if (text.length > max) throw bad(`Keep the ${what} under ${max} characters.`);
  return text;
}

export function parseProgressInput(body: unknown) {
  const b = asObject(body);
  if (!wholeIn(b.furthest, 0, LEARN_LIMITS.furthestMax)) throw bad("Furthest must be a whole number.");
  if (typeof b.finished !== "boolean") throw bad("Finished must be true or false.");
  return { bookId: parseBookId(b.bookId), chapter: parseChapter(b.chapter), furthest: b.furthest, finished: b.finished };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const shortText = (v: unknown, max: number) => typeof v === "string" && v.length <= max;
const scalar = (v: unknown) => (typeof v === "number" && Number.isFinite(v)) || shortText(v, 4000);

export interface TestAnswer {
  a: string | number | null;
  r: CheckResult | null;
}

export function parseAnswers(value: unknown): TestAnswer[] {
  if (!Array.isArray(value) || value.length > LEARN_LIMITS.items) throw bad("Answers must be a list, one per question.");
  if (bytes(value) > LEARN_LIMITS.answersBytes) throw bad("The answers are too long.");
  return value.map((x) => {
    if (!isObj(x) || !(x.a === null || x.a === undefined || scalar(x.a)) || !(x.r === null || x.r === undefined || RESULTS.includes(x.r as string))) {
      throw bad("Each answer needs a and r.");
    }
    return { a: (x.a ?? null) as string | number | null, r: (x.r ?? null) as CheckResult | null };
  });
}

function validItem(x: unknown): boolean {
  if (!isObj(x) || !shortText(x.q, 4000) || !x.q) return false;
  if (!Number.isInteger(x.chapter) || (x.chapter as number) < 0 || (x.chapter as number) > LEARN_LIMITS.chapterMax) return false;
  if (x.options !== undefined && !(Array.isArray(x.options) && x.options.length <= 10 && x.options.every((o) => shortText(o, 1000)))) return false;
  if (x.answer !== undefined && x.answer !== null && !scalar(x.answer)) return false;
  return x.idea === undefined || x.idea === null || shortText(x.idea, 1000);
}

export function parseTestInput(body: unknown) {
  const b = asObject(body);
  if (b.kind !== "quiz" && b.kind !== "test") throw bad("Kind must be quiz or test.");
  if (!Array.isArray(b.items) || b.items.length < 1 || b.items.length > LEARN_LIMITS.items) throw bad(`A test has 1 to ${LEARN_LIMITS.items} questions.`);
  if (bytes(b.items) > LEARN_LIMITS.itemsBytes) throw bad("The questions are too long.");
  if (!b.items.every(validItem)) throw bad("Each question needs q and a chapter number.");
  const chapter = b.chapter === null || b.chapter === undefined ? null : parseChapter(b.chapter);
  return { bookId: parseBookId(b.bookId), chapter, kind: b.kind as TestKind, items: b.items as unknown[] };
}

export interface TestPatch {
  answers?: TestAnswer[];
  status?: TestStatus;
  score?: number;
  total?: number;
}

export function parseTestPatch(body: unknown): TestPatch {
  const b = asObject(body);
  const patch: TestPatch = {};
  if ("answers" in b) patch.answers = parseAnswers(b.answers);
  if ("status" in b) {
    if (b.status !== "in_progress" && b.status !== "done") throw bad("Status must be in_progress or done.");
    patch.status = b.status;
  }
  for (const key of ["score", "total"] as const) {
    if (!(key in b) || b[key] === null) continue;
    if (!wholeIn(b[key], 0, LEARN_LIMITS.scoreMax)) throw bad(`${key === "score" ? "Score" : "Total"} must be a whole number.`);
    patch[key] = b[key] as number;
  }
  if (!Object.keys(patch).length) throw bad("Nothing to change.");
  return patch;
}

export function parseDoubtInput(body: unknown) {
  const b = asObject(body);
  if (b.source !== "lesson" && b.source !== "test") throw bad("Source must be lesson or test.");
  const answer = b.answer === null || b.answer === undefined || b.answer === "" ? null : cleanText(b.answer, LEARN_LIMITS.answer, "answer");
  return {
    bookId: parseBookId(b.bookId),
    chapter: parseChapter(b.chapter),
    source: b.source as DoubtSource,
    question: cleanText(b.question, LEARN_LIMITS.question, "question"),
    answer,
  };
}

export function parseDoubtAnswer(body: unknown): string {
  return cleanText(asObject(body).answer, LEARN_LIMITS.answer, "answer");
}

export function parseTeachDone(body: unknown) {
  const b = asObject(body);
  const unitId = b.unitId;
  if (typeof unitId !== "string" || unitId.length > LEARN_LIMITS.unitId || !/^[\w.:-]+$/.test(unitId)) throw bad("That worked example is not recognised.");
  return { bookId: parseBookId(b.bookId), chapter: parseChapter(b.chapter), unitId };
}

export function parseTestQuery(params: URLSearchParams): { bookId: string | null; status: TestStatus | null } {
  const book = params.get("bookId");
  const status = params.get("status");
  if (status !== null && status !== "in_progress" && status !== "done" && status !== "abandoned") throw bad("Status must be in_progress, done or abandoned.");
  return { bookId: book === null ? null : parseBookId(book), status };
}

export function optionalBookId(params: URLSearchParams): string | null {
  const book = params.get("bookId");
  return book === null || book === "" ? null : parseBookId(book);
}

const same = (x: unknown, y: unknown) => typeof x === typeof y ? x === y || (typeof x === "string" && x.trim().toLowerCase() === (y as string).trim().toLowerCase()) : false;

// v7 rule. Option items are checked against the stored answer; open items can only be judged by the tutor's r.
export function isRight(raw: object | undefined, ans: TestAnswer | undefined): boolean {
  if (!raw || !ans) return false;
  const item = raw as { options?: unknown; answer?: unknown };
  const options = Array.isArray(item.options) && item.options.length ? (item.options as unknown[]) : null;
  const key = item.answer;
  if (!options || key === undefined || key === null) return ans.r === "understood";
  const a = ans.a;
  const chosen = typeof a === "number" && Number.isInteger(a) && a >= 0 && a < options.length ? options[a] : a;
  const correct = typeof key === "number" && Number.isInteger(key) && key >= 0 && key < options.length ? options[key] : key;
  if (same(chosen, correct)) return true;
  if (options.some((o) => same(chosen, o))) return false;
  return ans.r === "understood" && typeof a === "string" && a.trim().length > 0;
}

export function scoreAnswers(items: unknown[], answers: TestAnswer[]): { score: number; total: number } {
  const score = items.filter((it, i) => isRight(it as object, answers[i])).length;
  return { score, total: items.length };
}

export type ChapterLookup = (bookId: string, viewer: string) => Promise<number | null>;

export async function assertBookChapter(lookup: ChapterLookup, bookId: string, chapter: number | null, viewer: string): Promise<void> {
  const max = await lookup(bookId, viewer);
  if (max === null) throw new HttpError(400, "unknown_book", "We could not find that book.");
  if (chapter !== null && chapter > max) throw bad("That chapter is not in this book.");
}
