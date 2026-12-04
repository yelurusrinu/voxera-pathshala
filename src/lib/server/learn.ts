import { randomUUID } from "node:crypto";
import type { Doubt, LearnSummary, ProgressRecord, TestAnswer, TestAttempt, TestAttemptSummary, TestItem } from "@/lib/learn/client";
import { assertStudent, createLimiter, validId } from "./classRules";
import { query, transaction } from "./db";
import { HttpError } from "./httpError";
import { bookChapters } from "./bookScope";
import {
  assertBookChapter,
  LEARN_LIMITS,
  parseDoubtAnswer,
  parseDoubtInput,
  parseProgressInput,
  parseTeachDone,
  parseTestInput,
  parseTestPatch,
  scoreAnswers,
  type DoubtSource,
  type TestKind,
  type TestStatus,
} from "./learnRules";
import type { CurrentUser } from "./session";

type User = Pick<CurrentUser, "id" | "role">;

const writeLimit = createLimiter(LEARN_LIMITS.writesPerMinute, 60_000);

function writer(user: User) {
  assertStudent(user);
  if (!writeLimit(user.id)) throw new HttpError(429, "limit", "Slow down a little and try again in a minute.");
}

export interface ProgressRow {
  user_id: string;
  book_id: string;
  chapter: number;
  furthest: number;
  finished: boolean;
  updated_at: Date;
}

export interface TestRow {
  id: string;
  user_id: string;
  book_id: string;
  chapter: number | null;
  kind: TestKind;
  status: TestStatus;
  items?: TestItem[];
  answers?: TestAnswer[];
  score: number | null;
  total: number | null;
  started_at: Date;
  finished_at: Date | null;
}

export interface DoubtRow {
  id: string;
  user_id: string;
  book_id: string;
  chapter: number;
  source: DoubtSource;
  question: string;
  answer: string | null;
  created_at: Date;
}

export const toProgress = (r: ProgressRow): ProgressRecord => ({
  bookId: r.book_id,
  chapter: r.chapter,
  furthest: r.furthest,
  finished: r.finished,
  updatedAt: r.updated_at.toISOString(),
});

export const toTestSummary = (r: TestRow): TestAttemptSummary => ({
  id: r.id,
  bookId: r.book_id,
  chapter: r.chapter,
  kind: r.kind,
  status: r.status,
  score: r.score,
  total: r.total,
  startedAt: r.started_at.toISOString(),
  finishedAt: r.finished_at?.toISOString() ?? null,
});

export const toTest = (r: TestRow): TestAttempt => ({ ...toTestSummary(r), items: r.items ?? [], answers: r.answers ?? [] });

export const toDoubt = (r: DoubtRow): Doubt => ({
  id: r.id,
  bookId: r.book_id,
  chapter: r.chapter,
  source: r.source,
  question: r.question,
  answer: r.answer,
  createdAt: r.created_at.toISOString(),
});

export const SUMMARY_COLUMNS = "id, user_id, book_id, chapter, kind, status, score, total, started_at, finished_at";

export async function saveProgress(user: User, body: unknown): Promise<ProgressRecord> {
  writer(user);
  const p = parseProgressInput(body);
  await assertBookChapter(bookChapters, p.bookId, p.chapter, user.id);
  const [row] = await query<ProgressRow>(
    `insert into progress (user_id, book_id, chapter, furthest, finished)
     select $1, $2, $3, $4, $5
     where (select count(*) from progress where user_id = $1) < ${LEARN_LIMITS.progressPerUser}
        or exists (select 1 from progress where user_id = $1 and book_id = $2 and chapter = $3)
     on conflict (user_id, book_id, chapter) do update set furthest = greatest(progress.furthest, excluded.furthest),
       finished = progress.finished or excluded.finished, updated_at = now()
     returning *`,
    [user.id, p.bookId, p.chapter, p.furthest, p.finished],
  );
  if (!row) throw new HttpError(409, "limit", "You have saved progress in too many chapters. Please contact support.");
  return toProgress(row);
}

export async function startTest(user: User, body: unknown): Promise<{ id: string }> {
  writer(user);
  const t = parseTestInput(body);
  await assertBookChapter(bookChapters, t.bookId, t.chapter, user.id);
  const [{ n }] = await query<{ n: number }>("select count(*)::int as n from test_attempts where user_id = $1", [user.id]);
  if (n >= LEARN_LIMITS.attemptsPerUser) throw new HttpError(409, "limit", "You have saved too many tests. Please contact support.");
  const id = randomUUID();
  await transaction(async (tx) => {
    await tx(
      "update test_attempts set status = 'abandoned' where user_id = $1 and book_id = $2 and chapter is not distinct from $3 and status = 'in_progress'",
      [user.id, t.bookId, t.chapter],
    );
    await tx("insert into test_attempts (id, user_id, book_id, chapter, kind, items) values ($1, $2, $3, $4, $5, $6)", [id, user.id, t.bookId, t.chapter, t.kind, JSON.stringify(t.items)]);
  });
  return { id };
}

const noTest = () => new HttpError(404, "not_found", "We could not find that test.");

export async function updateTest(user: User, id: string, body: unknown): Promise<TestAttemptSummary> {
  writer(user);
  if (!validId(id)) throw noTest();
  const p = parseTestPatch(body);
  return transaction(async (tx) => {
    const [cur] = await tx<TestRow>("select * from test_attempts where id = $1 and user_id = $2 for update", [id, user.id]);
    if (!cur) throw noTest();
    if (cur.status !== "in_progress") throw new HttpError(409, "done", "This test is already finished or was replaced by a newer one.");
    const items = cur.items ?? [];
    const answers = p.answers ?? cur.answers ?? [];
    if (answers.length > items.length) throw new HttpError(400, "bad_request", "The answers do not match the questions.");
    const done = p.status === "done";
    const result = done ? scoreAnswers(items, answers) : { score: null, total: null };
    const [row] = await tx<TestRow>(
      `update test_attempts set answers = $3::jsonb, status = $4, score = $5, total = $6,
         finished_at = case when $4 = 'done' then now() else finished_at end
       where id = $1 and user_id = $2 returning ${SUMMARY_COLUMNS}`,
      [id, user.id, JSON.stringify(answers), done ? "done" : "in_progress", result.score, result.total],
    );
    return toTestSummary(row);
  });
}

export async function listTests(user: User, filter: { bookId: string | null; status: TestStatus | null }): Promise<TestAttempt[]> {
  assertStudent(user);
  const rows = await query<TestRow>(
    `select * from test_attempts where user_id = $1 and ($2::text is null or book_id = $2) and ($3::text is null or status = $3)
     order by started_at desc limit 20`,
    [user.id, filter.bookId, filter.status],
  );
  return rows.map(toTest);
}

export async function getTest(user: User, id: string): Promise<TestAttempt> {
  assertStudent(user);
  if (!validId(id)) throw noTest();
  const [row] = await query<TestRow>("select * from test_attempts where id = $1 and user_id = $2", [id, user.id]);
  if (!row) throw noTest();
  return toTest(row);
}

export async function addDoubt(user: User, body: unknown): Promise<Doubt> {
  writer(user);
  const d = parseDoubtInput(body);
  await assertBookChapter(bookChapters, d.bookId, d.chapter, user.id);
  const [{ n }] = await query<{ n: number }>("select count(*)::int as n from doubts where user_id = $1", [user.id]);
  if (n >= LEARN_LIMITS.doubtsPerUser) throw new HttpError(409, "limit", "You have saved too many doubts. Please contact support.");
  const [row] = await query<DoubtRow>(
    "insert into doubts (id, user_id, book_id, chapter, source, question, answer) values ($1, $2, $3, $4, $5, $6, $7) returning *",
    [randomUUID(), user.id, d.bookId, d.chapter, d.source, d.question, d.answer],
  );
  return toDoubt(row);
}

export async function answerDoubt(user: User, id: string, body: unknown): Promise<Doubt> {
  writer(user);
  const answer = parseDoubtAnswer(body);
  const missing = new HttpError(404, "not_found", "We could not find that doubt.");
  if (!validId(id)) throw missing;
  const [row] = await query<DoubtRow>("update doubts set answer = $3 where id = $1 and user_id = $2 returning *", [id, user.id, answer]);
  if (!row) throw missing;
  return toDoubt(row);
}

export async function markTeachDone(user: User, body: unknown): Promise<void> {
  writer(user);
  const t = parseTeachDone(body);
  await assertBookChapter(bookChapters, t.bookId, t.chapter, user.id);
  await query(
    `insert into teach_done (user_id, book_id, chapter, unit_id) select $1, $2, $3, $4
     where (select count(*) from teach_done where user_id = $1) < ${LEARN_LIMITS.teachDonePerUser} on conflict do nothing`,
    [user.id, t.bookId, t.chapter, t.unitId],
  );
}

export async function learnSummary(user: User, bookId: string | null): Promise<LearnSummary> {
  assertStudent(user);
  const [progress, tests, doubts] = await Promise.all([
    query<ProgressRow>("select * from progress where user_id = $1 and ($2::text is null or book_id = $2) order by book_id, chapter limit 3000", [user.id, bookId]),
    query<TestRow>(
      `select ${SUMMARY_COLUMNS} from test_attempts where user_id = $1 and ($2::text is null or book_id = $2) order by started_at desc limit 200`,
      [user.id, bookId],
    ),
    query<DoubtRow>("select * from doubts where user_id = $1 and ($2::text is null or book_id = $2) order by created_at desc limit 500", [user.id, bookId]),
  ]);
  return { progress: progress.map(toProgress), tests: tests.map(toTestSummary), doubts: doubts.map(toDoubt) };
}
