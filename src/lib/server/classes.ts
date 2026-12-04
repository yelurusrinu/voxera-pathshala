import { randomUUID } from "node:crypto";
import {
  ANNOUNCEMENTS_PER_CLASS,
  assertStudent,
  assertTeacher,
  LIMITS,
  newClassCode,
  noClass,
  newPassword,
  normalizeCode,
  parseAnnouncement,
  parseAssignmentInput,
  parseAssignmentPatch,
  parseBookIds,
  parseClassInput,
  parseClassPatch,
  parseNoteInput,
  parseNoteText,
  classEnded,
  createLimiter,
  dayText,
  ENDED_SQL,
  validId,
  type AssignmentKind,
} from "./classRules";
import { query, transaction, type Tx } from "./db";
import { HttpError } from "./httpError";
import { guardedJoin, ipKey, type JoinAttemptStore } from "./joinGuard";
import { auth } from "./auth";
import { toDoubt, toProgress, toTest, type DoubtRow, type ProgressRow, type TestRow } from "./learn";
import { cellFor, progressKeys, studentState, WEAK_BELOW, type StateRow } from "./progress";
import { classBooks, emptyRecords, hasRecords, lastActive, scopeSql, recordCell, type RecordCell, type RecordSet } from "./records";

export { classBooks };
import { isUsernameEmail } from "./username";
import type { CurrentUser } from "./session";
import { ncertChapterFiles } from "@/lib/upload/registry";

type User = Pick<CurrentUser, "id" | "role"> & Partial<Pick<CurrentUser, "teacherStatus" | "emailVerified">>;

interface ClassRow {
  id: string;
  teacher_id: string;
  name: string;
  grade: number;
  subject: string | null;
  code: string;
  created_at: Date;
  archived: boolean;
  ends_on: Date | string | null;
  book_ids: string[];
  students?: number;
}

interface AssignmentRow {
  id: string;
  class_id: string;
  book_id: string;
  lesson: number;
  kind: AssignmentKind;
  unit_id: string | null;
  title: string;
  due_at: Date | null;
  created_at: Date;
}

interface NoteRow {
  id: string;
  class_id: string;
  book_id: string;
  lesson: number;
  text: string;
  created_at: Date;
  updated_at: Date;
}

export const toClass = (r: ClassRow) => ({
  id: r.id,
  name: r.name,
  grade: r.grade,
  subject: r.subject,
  code: r.code,
  archived: classEnded(r),
  endsOn: dayText(r.ends_on),
  books: r.book_ids ?? [],
  createdAt: r.created_at.toISOString(),
  ...(r.students !== undefined ? { students: Number(r.students), studentCount: Number(r.students) } : {}),
});

export const toAssignment = (r: AssignmentRow) => ({
  id: r.id,
  classId: r.class_id,
  bookId: r.book_id,
  lesson: r.lesson,
  kind: r.kind,
  unitId: r.unit_id,
  title: r.title,
  dueAt: r.due_at?.toISOString() ?? null,
  createdAt: r.created_at.toISOString(),
});

const toNote = (r: NoteRow) => ({
  id: r.id,
  bookId: r.book_id,
  lesson: r.lesson,
  text: r.text,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

const full = (message: string) => new HttpError(409, "limit", message);

export async function syncClassBooks(run: Tx, classId: string, bookIds: string[]) {
  await run("delete from class_books where class_id = $1 and not (book_id = any($2))", [classId, bookIds]);
  await run("insert into class_books (class_id, book_id) select $1, unnest($2::text[]) on conflict do nothing", [classId, bookIds]);
}

async function ownedClass(user: User, classId: string, run: Tx = query, lock = false): Promise<ClassRow> {
  assertTeacher(user);
  if (!validId(classId)) throw noClass();
  const [row] = await run<ClassRow>(`select * from classes where id = $1 and teacher_id = $2${lock ? " for update" : ""}`, [classId, user.id]);
  if (!row) throw noClass();
  return row;
}

async function openClass(user: User, classId: string, run: Tx = query, lock = false): Promise<ClassRow> {
  const cls = await ownedClass(user, classId, run, lock);
  if (classEnded(cls)) throw new HttpError(409, "ended", "This class has ended. Reopen it to make changes.");
  return cls;
}

export async function createClass(user: User, body: unknown) {
  assertTeacher(user);
  const input = parseClassInput(body);
  return transaction(async (tx) => {
    await tx("select pg_advisory_xact_lock(hashtext($1))", [`classes:${user.id}`]);
    const [{ active, total }] = await tx<{ active: number; total: number }>(
      `select count(*) filter (where not ${ENDED_SQL})::int as active, count(*)::int as total from classes c where teacher_id = $1`,
      [user.id],
    );
    if (active >= LIMITS.activeClassesPerTeacher) throw full(`You can have up to ${LIMITS.activeClassesPerTeacher} classes. Archive an old class first.`);
    if (total >= LIMITS.classesPerTeacher) throw full("You have too many classes, including archived ones.");
    for (let attempt = 0; attempt < 8; attempt++) {
      const [row] = await tx<ClassRow>(
        `insert into classes (id, teacher_id, name, grade, subject, code, book_ids) values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (code) do nothing returning *`,
        [randomUUID(), user.id, input.name, input.grade, input.subject, newClassCode(), input.bookIds],
      );
      if (row) {
        await syncClassBooks(tx, row.id, row.book_ids);
        return toClass({ ...row, students: 0 });
      }
    }
    throw new HttpError(503, "server", "We could not make a join code. Please try again.");
  });
}

export async function listClasses(user: User) {
  const teaching =
    user.role === "teacher"
      ? await query<ClassRow>(
          `select c.*, (select count(*) from class_members m where m.class_id = c.id)::int as students
           from classes c where c.teacher_id = $1 order by ${ENDED_SQL}, c.created_at desc`,
          [user.id],
        )
      : [];
  const joined = await query<{ id: string; name: string; grade: number; subject: string | null; book_ids: string[]; teacher_name: string; latest: Date | null; archived: boolean; ends_on: Date | null }>(
    `select c.id, c.name, c.grade, c.subject, c.book_ids, c.archived, c.ends_on, u.name as teacher_name,
       (select max(a.created_at) from announcements a where a.class_id = c.id) as latest
     from class_members m join classes c on c.id = m.class_id join "user" u on u.id = c.teacher_id
     where m.user_id = $1 order by ${ENDED_SQL}, m.joined_at desc`,
    [user.id],
  );
  return {
    teaching: teaching.map(toClass),
    joined: joined.map((r) => ({
      id: r.id,
      name: r.name,
      grade: r.grade,
      subject: r.subject,
      teacherName: r.teacher_name,
      books: r.book_ids ?? [],
      archived: classEnded(r),
      endsOn: dayText(r.ends_on),
      latestAnnouncementAt: r.latest?.toISOString() ?? null,
    })),
  };
}

const joinAttempts: JoinAttemptStore = {
  async counts(userId, ip, since) {
    const [row] = await query<{ user: number; ip: number; global: number }>(
      `select count(*) filter (where user_id = $1)::int as "user", count(*) filter (where ip = $2)::int as ip, count(*)::int as global
         from join_attempts where at > $3`,
      [userId, ip, since],
    );
    return row;
  },
  async recordFailure(userId, ip, at) {
    await query("insert into join_attempts (user_id, ip, at) values ($1, $2, $3)", [userId, ip, at]);
    await query("delete from join_attempts where at < now() - interval '1 day'");
  },
};

export async function joinClass(user: User, body: unknown, ip: string | null) {
  assertStudent(user);
  const ipHash = ipKey(ip, process.env.BETTER_AUTH_SECRET ?? "");
  return guardedJoin(joinAttempts, user.id, ipHash, () => joinByCode(user, body));
}

async function joinByCode(user: User, body: unknown) {
  const code = normalizeCode((body as { code?: unknown } | null)?.code);
  const missing = new HttpError(404, "not_found", "No class has that code. Check it with your teacher.");
  if (!code) throw missing;
  return transaction(async (tx) => {
    const [cls] = await tx<ClassRow & { teacher_name: string }>(
      `select c.*, u.name as teacher_name from classes c join "user" u on u.id = c.teacher_id where c.code = $1 for update of c`,
      [code],
    );
    if (!cls || classEnded(cls)) throw missing;
    const shape = { id: cls.id, name: cls.name, grade: cls.grade, subject: cls.subject, teacherName: cls.teacher_name, books: cls.book_ids ?? [], archived: false, endsOn: dayText(cls.ends_on) };
    const [already] = await tx("select 1 from class_members where class_id = $1 and user_id = $2", [cls.id, user.id]);
    if (already) return shape;
    const [{ n }] = await tx<{ n: number }>("select count(*)::int as n from class_members where class_id = $1", [cls.id]);
    if (n >= LIMITS.studentsPerClass) throw full("This class is full. Ask your teacher.");
    const [{ mine }] = await tx<{ mine: number }>("select count(*)::int as mine from class_members where user_id = $1", [user.id]);
    if (mine >= LIMITS.classesPerStudent) throw full(`You can be in up to ${LIMITS.classesPerStudent} classes. Leave an old one first.`);
    await tx("insert into class_members (class_id, user_id) values ($1, $2) on conflict do nothing", [cls.id, user.id]);
    return shape;
  });
}

export async function leaveClass(user: User, classId: string) {
  if (!validId(classId)) throw noClass();
  const rows = await query("delete from class_members where class_id = $1 and user_id = $2 returning 1", [classId, user.id]);
  if (!rows.length) throw noClass();
}

export async function removeStudent(user: User, classId: string, studentId: string) {
  await ownedClass(user, classId);
  if (!validId(studentId)) throw new HttpError(404, "not_found", "That student is not in this class.");
  await query("delete from class_members where class_id = $1 and user_id = $2", [classId, studentId]);
}

interface MemberRow {
  id: string;
  name: string;
  grade: number | null;
  joinedAt: Date;
  username: string | null;
  email: string;
}

async function members(classId: string) {
  const rows = await query<MemberRow>(
    `select u.id, u.name, u.grade, u.username, u.email, m.joined_at as "joinedAt"
     from class_members m join "user" u on u.id = m.user_id where m.class_id = $1 order by lower(u.name), u.id`,
    [classId],
  );
  return rows.map(({ email, username, ...m }) => {
    const hasEmail = !isUsernameEmail(email);
    return { ...m, username: hasEmail ? null : username, hasEmail };
  });
}

async function assignmentsOf(classId: string) {
  return query<AssignmentRow>("select * from assignments where class_id = $1 order by created_at desc", [classId]);
}

async function memberClass(user: User, classId: string) {
  if (!validId(classId)) throw noClass();
  const [row] = await query<ClassRow & { teacher_name: string }>(
    `select c.*, u.name as teacher_name from classes c join class_members m on m.class_id = c.id and m.user_id = $2
     join "user" u on u.id = c.teacher_id where c.id = $1`,
    [classId, user.id],
  );
  if (!row) throw noClass();
  return row;
}

export async function classDetail(user: User, classId: string) {
  if (user.role !== "teacher") return classSpace(user, classId);
  const cls = await ownedClass(user, classId);
  const [students, assignments] = await Promise.all([members(classId), assignmentsOf(classId)]);
  return { class: toClass({ ...cls, students: students.length }), students, assignments: assignments.map(toAssignment) };
}

async function classSpace(user: User, classId: string) {
  const cls = await memberClass(user, classId);
  const [assignments, notes, announcements] = await Promise.all([
    myAssignments(user, classId),
    query<NoteRow>("select * from class_notes where class_id = $1 order by book_id, lesson, created_at limit 500", [classId]),
    announcementRows(classId),
  ]);
  return {
    class: { id: cls.id, name: cls.name, grade: cls.grade, subject: cls.subject, teacherName: cls.teacher_name, books: cls.book_ids ?? [], archived: classEnded(cls), endsOn: dayText(cls.ends_on) },
    assignments,
    notes: notes.map(toNote),
    announcements,
  };
}

export async function updateClass(user: User, classId: string, body: unknown) {
  const patch = parseClassPatch(body);
  return transaction(async (tx) => {
    const cls = await ownedClass(user, classId, tx, true);
    const bookIds = patch.bookIds === undefined ? null : parseBookIds(patch.bookIds, cls.grade);
    const reopening = classEnded(cls) && !classEnded({ archived: patch.archived ?? cls.archived, ends_on: patch.endsOn !== undefined ? patch.endsOn : cls.ends_on });
    if (reopening) {
      const [{ active }] = await tx<{ active: number }>(`select count(*)::int as active from classes c where teacher_id = $1 and not ${ENDED_SQL}`, [user.id]);
      if (active >= LIMITS.activeClassesPerTeacher) throw full(`You can have up to ${LIMITS.activeClassesPerTeacher} classes. Archive another class first.`);
    }
    const [row] = await tx<ClassRow>(
      `update classes set name = coalesce($2, name), archived = coalesce($3, archived), book_ids = coalesce($4, book_ids),
         ends_on = case when $5::boolean then $6::date else ends_on end where id = $1 returning *`,
      [classId, patch.name ?? null, patch.archived ?? null, bookIds, patch.endsOn !== undefined, patch.endsOn ?? null],
    );
    if (bookIds) await syncClassBooks(tx, classId, bookIds);
    return toClass(row);
  });
}

const noAssignment = () => new HttpError(404, "not_found", "We could not find that piece of homework.");

export async function createAssignment(user: User, classId: string, body: unknown) {
  return transaction(async (tx) => {
    const cls = await openClass(user, classId, tx, true);
    const input = parseAssignmentInput(body, cls.grade, Date.now(), cls.book_ids ?? []);
    const [{ n }] = await tx<{ n: number }>("select count(*)::int as n from assignments where class_id = $1", [classId]);
    if (n >= LIMITS.assignmentsPerClass) throw full(`A class can have up to ${LIMITS.assignmentsPerClass} pieces of homework. Delete some old ones first.`);
    const [row] = await tx<AssignmentRow>(
      `insert into assignments (id, class_id, book_id, lesson, kind, unit_id, title, due_at) values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
      [randomUUID(), classId, input.bookId, input.lesson, input.kind, input.unitId, input.title, input.dueAt],
    );
    return toAssignment(row);
  });
}

export async function updateAssignment(user: User, classId: string, body: unknown) {
  await openClass(user, classId);
  const id = (body as { id?: unknown } | null)?.id;
  if (!validId(id)) throw noAssignment();
  const patch = parseAssignmentPatch(body);
  const [row] = await query<AssignmentRow>(
    `update assignments set title = coalesce($3, title), due_at = case when $4::boolean then $5::timestamptz else due_at end
     where id = $1 and class_id = $2 returning *`,
    [id, classId, patch.title ?? null, "dueAt" in patch, patch.dueAt ?? null],
  );
  if (!row) throw noAssignment();
  return toAssignment(row);
}

export async function deleteAssignment(user: User, classId: string, id: unknown) {
  await openClass(user, classId);
  if (!validId(id)) throw noAssignment();
  const rows = await query("delete from assignments where id = $1 and class_id = $2 returning 1", [id, classId]);
  if (!rows.length) throw noAssignment();
}

const chapterFiles = (bookIds: Set<string>) => ncertChapterFiles([...bookIds]);

// Fallback for students whose app has not written learning records yet. Reads only the exact keys from progressKeys(); never voxera:mynotes:*.
async function stateRows(userIds: string[], bookIds: Iterable<string>): Promise<StateRow[]> {
  if (!userIds.length) return [];
  const rows = await query<{ user_id: string; key: string; value: unknown; updated_at: Date }>(
    `select s.user_id, s.key, s.updated_at,
       case
         when s.key like 'voxera:context:%' then (select jsonb_build_object('tests', j->'tests', 'drill', j->'drill', 'doubts', j->'doubts') from (select try_jsonb(s.value) as j) x)
         when s.key = 'voxera:stats' then jsonb_build_object('finished', try_jsonb(s.value)->'finished')
         else try_jsonb(s.value)
       end as value
     from user_state s where s.user_id = any($1) and s.key = any($2)`,
    [userIds, progressKeys(bookIds)],
  );
  return rows.map((r) => ({ userId: r.user_id, key: r.key, value: r.value, updatedAt: r.updated_at }));
}

async function recordsFor(userIds: string[], books: string[], classId?: string): Promise<Map<string, RecordSet>> {
  const out = new Map<string, RecordSet>(userIds.map((id) => [id, emptyRecords()]));
  if (!userIds.length || !books.length) return out;
  const args = classId ? [userIds, books, classId] : [userIds, books];
  const [progress, tests, teach] = await Promise.all([
    query<{ user_id: string; book_id: string; chapter: number; finished: boolean; updated_at: Date }>(
      `select user_id, book_id, chapter, finished, updated_at from progress t where user_id = any($1) and book_id = any($2)${scopeSql("created_at", !!classId)}`,
      args,
    ),
    query<{ user_id: string; book_id: string; chapter: number | null; status: "in_progress" | "done" | "abandoned"; score: number | null; total: number | null; started_at: Date; finished_at: Date | null }>(
      `select user_id, book_id, chapter, status, score, total, started_at, finished_at from test_attempts t
       where user_id = any($1) and book_id = any($2) and status = 'done'${scopeSql("started_at", !!classId)}`,
      args,
    ),
    query<{ user_id: string; book_id: string; chapter: number; unit_id: string; done_at: Date }>(
      `select user_id, book_id, chapter, unit_id, done_at from teach_done t where user_id = any($1) and book_id = any($2)${scopeSql("done_at", !!classId)}`,
      args,
    ),
  ]);
  for (const r of progress) out.get(r.user_id)?.progress.push({ bookId: r.book_id, chapter: r.chapter, finished: r.finished, updatedAt: r.updated_at });
  for (const r of tests)
    out.get(r.user_id)?.tests.push({ bookId: r.book_id, chapter: r.chapter, status: r.status, score: r.score, total: r.total, startedAt: r.started_at, finishedAt: r.finished_at });
  for (const r of teach) out.get(r.user_id)?.teach.push({ bookId: r.book_id, chapter: r.chapter, unitId: r.unit_id, doneAt: r.done_at });
  return out;
}

const refOf = (a: AssignmentRow) => ({ id: a.id, bookId: a.book_id, lesson: a.lesson, kind: a.kind, unitId: a.unit_id, createdAt: a.created_at });

export async function classProgress(user: User, classId: string) {
  const cls = await ownedClass(user, classId);
  const [students, assignments] = await Promise.all([members(classId), assignmentsOf(classId)]);
  const books = classBooks(cls);
  const scope = new Set(books);
  const scoped = assignments.filter((a) => scope.has(a.book_id));
  const refs = scoped.map(refOf);
  const ids = students.map((s) => s.id);
  const records = await recordsFor(ids, books, classId);

  const cells: Record<string, Record<string, RecordCell>> = {};
  const rows = students.map((s) => {
    const r = records.get(s.id)!;
    cells[s.id] = Object.fromEntries(refs.map((a) => [a.id, recordCell(r, a)]));
    const at = lastActive(r);
    return { ...s, lastActive: at ? new Date(at).toISOString() : null };
  });

  const weakTopics = [...new Set(refs.filter((a) => a.kind === "quiz").map((a) => `${a.bookId}#${a.lesson}`))]
    .map((key) => {
      const [bookId, lesson] = [key.slice(0, key.lastIndexOf("#")), Number(key.slice(key.lastIndexOf("#") + 1))];
      const quizIds = refs.filter((a) => a.kind === "quiz" && a.bookId === bookId && a.lesson === lesson).map((a) => a.id);
      const scores = ids.flatMap((id) => {
        const s = quizIds.map((q) => cells[id][q]?.score).filter((x): x is number => x !== undefined);
        return s.length ? [Math.max(...s)] : [];
      });
      if (!scores.length) return null;
      const average = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
      return { bookId, lesson, average, students: scores.filter((x) => x < WEAK_BELOW).length };
    })
    .filter((t): t is NonNullable<typeof t> => !!t && t.average < WEAK_BELOW)
    .sort((a, b) => a.average - b.average)
    .slice(0, 8);

  const doubtRows = ids.length && books.length
    ? await query<DoubtRow & { name: string }>(
        `select t.*, u.name from doubts t join "user" u on u.id = t.user_id
         where t.user_id = any($1) and t.book_id = any($2)${scopeSql("created_at", true)} order by t.created_at desc limit 200`,
        [ids, books, classId],
      )
    : [];
  const doubts = doubtRows.map((d) => ({ ...toDoubt(d), studentId: d.user_id, studentName: d.name }));

  return { students: rows, cells, doubts, weakTopics, assignments: scoped.map(toAssignment), books };
}

export async function studentDetail(user: User, classId: string, studentId: string) {
  const cls = await ownedClass(user, classId);
  const missing = new HttpError(404, "not_found", "That student is not in this class.");
  if (!validId(studentId)) throw missing;
  const [student] = (await members(classId)).filter((m) => m.id === studentId);
  if (!student) throw missing;
  const books = classBooks(cls);
  if (!books.length) return { student, books, progress: [], tests: [], doubts: [], teachDone: [] };
  const args = [studentId, books, classId];
  const [progress, tests, doubts, teach] = await Promise.all([
    query<ProgressRow>(`select * from progress t where user_id = $1 and book_id = any($2)${scopeSql("created_at", true)} order by book_id, chapter`, args),
    query<TestRow>(
      `select * from test_attempts t where user_id = $1 and book_id = any($2) and status <> 'abandoned'${scopeSql("started_at", true)} order by started_at desc limit 100`,
      args,
    ),
    query<DoubtRow>(`select * from doubts t where user_id = $1 and book_id = any($2)${scopeSql("created_at", true)} order by created_at desc limit 300`, args),
    query<{ book_id: string; chapter: number; unit_id: string; done_at: Date }>(
      `select book_id, chapter, unit_id, done_at from teach_done t where user_id = $1 and book_id = any($2)${scopeSql("done_at", true)} order by done_at desc limit 1000`,
      args,
    ),
  ]);
  return {
    student,
    books,
    progress: progress.map(toProgress),
    tests: tests.map(toTest),
    doubts: doubts.map(toDoubt),
    teachDone: teach.map((t) => ({ bookId: t.book_id, chapter: t.chapter, unitId: t.unit_id, doneAt: t.done_at.toISOString() })),
  };
}

export async function myAssignments(user: User, classId?: string) {
  const rows = await query<AssignmentRow & { class_name: string }>(
    `select a.*, c.name as class_name from assignments a
     join classes c on c.id = a.class_id
     join class_members m on m.class_id = c.id and m.user_id = $1
     where ($2::text is null and not ${ENDED_SQL} or c.id = $2) order by a.due_at asc nulls last, a.created_at desc limit 300`,
    [user.id, classId ?? null],
  );
  const books = new Set(rows.map((r) => r.book_id));
  const records = (await recordsFor([user.id], [...books])).get(user.id)!;
  const legacyBooks = new Set([...books].filter((b) => !hasRecords(records, b)));
  const state = legacyBooks.size ? studentState(await stateRows([user.id], legacyBooks), await chapterFiles(legacyBooks)) : null;
  return rows.map((r) => {
    const ref = refOf(r);
    const done = state && legacyBooks.has(r.book_id) ? cellFor(state, ref).done : recordCell(records, ref).done;
    return {
      id: r.id,
      classId: r.class_id,
      className: r.class_name,
      bookId: r.book_id,
      lesson: r.lesson,
      kind: r.kind,
      ...(r.unit_id ? { unitId: r.unit_id } : {}),
      title: r.title,
      ...(r.due_at ? { dueAt: r.due_at.toISOString() } : {}),
      done,
    };
  });
}

async function announcementRows(classId: string) {
  const rows = await query<{ id: string; text: string; created_at: Date }>(
    "select id, text, created_at from announcements where class_id = $1 order by created_at desc limit 100",
    [classId],
  );
  return rows.map((r) => ({ id: r.id, text: r.text, createdAt: r.created_at.toISOString() }));
}

export async function listAnnouncements(user: User, classId: string) {
  if (user.role === "teacher") await ownedClass(user, classId);
  else await memberClass(user, classId);
  return announcementRows(classId);
}

export async function createAnnouncement(user: User, classId: string, body: unknown) {
  const text = parseAnnouncement(body);
  return transaction(async (tx) => {
    await openClass(user, classId, tx, true);
    const [{ n }] = await tx<{ n: number }>("select count(*)::int as n from announcements where class_id = $1", [classId]);
    if (n >= ANNOUNCEMENTS_PER_CLASS) throw full(`A class can have up to ${ANNOUNCEMENTS_PER_CLASS} announcements. Delete some old ones first.`);
    const [row] = await tx<{ id: string; text: string; created_at: Date }>(
      "insert into announcements (id, class_id, text) values ($1, $2, $3) returning id, text, created_at",
      [randomUUID(), classId, text],
    );
    return { id: row.id, text: row.text, createdAt: row.created_at.toISOString() };
  });
}

export async function deleteAnnouncement(user: User, classId: string, id: unknown) {
  await openClass(user, classId);
  const missing = new HttpError(404, "not_found", "We could not find that announcement.");
  if (!validId(id)) throw missing;
  const rows = await query("delete from announcements where id = $1 and class_id = $2 returning 1", [id, classId]);
  if (!rows.length) throw missing;
}

const resetLimit = createLimiter(20, 10 * 60_000);

export async function resetStudentPassword(user: User, classId: string, studentId: string) {
  await ownedClass(user, classId);
  const missing = new HttpError(404, "not_found", "That student is not in this class.");
  if (!validId(studentId)) throw missing;
  if (!resetLimit(user.id)) throw new HttpError(429, "limit", "Too many password resets. Try again in a few minutes.");
  const [member] = await query<{ email: string; role: string | null }>(
    `select u.email, u.role from class_members m join "user" u on u.id = m.user_id where m.class_id = $1 and m.user_id = $2`,
    [classId, studentId],
  );
  if (!member) throw missing;
  if (!isUsernameEmail(member.email) || member.role === "teacher") {
    throw new HttpError(403, "has_email", "This student signed up with an email. They can reset their own password from the login page.");
  }
  const password = newPassword();
  const hash = await (await auth.$context).password.hash(password);
  await transaction(async (tx) => {
    const updated = await tx(`update account set password = $2, "updatedAt" = now() where "userId" = $1 and "providerId" = 'credential' returning 1`, [studentId, hash]);
    if (!updated.length) throw missing;
    await tx('delete from session where "userId" = $1', [studentId]);
    await tx("insert into audit_log (actor_id, action, target_id, detail) values ($1, 'student_password_reset', $2, $3)", [user.id, studentId, JSON.stringify({ classId })]);
  });
  console.info(`[audit] teacher ${user.id} reset the password of student ${studentId} in class ${classId}`);
  return { password };
}

const noNote = () => new HttpError(404, "not_found", "We could not find that note.");

export async function classNotes(user: User, classId: string) {
  await ownedClass(user, classId);
  const rows = await query<NoteRow>("select * from class_notes where class_id = $1 order by book_id, lesson, created_at", [classId]);
  return rows.map(toNote);
}

export async function createNote(user: User, classId: string, body: unknown) {
  return transaction(async (tx) => {
    const cls = await openClass(user, classId, tx, true);
    const input = parseNoteInput(body, cls.book_ids ?? []);
    const [{ n }] = await tx<{ n: number }>("select count(*)::int as n from class_notes where class_id = $1", [classId]);
    if (n >= LIMITS.notesPerClass) throw full(`A class can have up to ${LIMITS.notesPerClass} notes. Delete some old ones first.`);
    const [row] = await tx<NoteRow>(
      "insert into class_notes (id, class_id, book_id, lesson, text) values ($1, $2, $3, $4, $5) returning *",
      [randomUUID(), classId, input.bookId, input.lesson, input.text],
    );
    return toNote(row);
  });
}

export async function updateNote(user: User, classId: string, body: unknown) {
  await openClass(user, classId);
  const id = (body as { id?: unknown } | null)?.id;
  if (!validId(id)) throw noNote();
  const text = parseNoteText((body as { text?: unknown }).text);
  const [row] = await query<NoteRow>(
    "update class_notes set text = $3, updated_at = now() where id = $1 and class_id = $2 returning *",
    [id, classId, text],
  );
  if (!row) throw noNote();
  return toNote(row);
}

export async function deleteNote(user: User, classId: string, id: unknown) {
  await openClass(user, classId);
  if (!validId(id)) throw noNote();
  const rows = await query("delete from class_notes where id = $1 and class_id = $2 returning 1", [id, classId]);
  if (!rows.length) throw noNote();
}

export async function notesForLesson(user: User, bookId: unknown, lesson: unknown) {
  const n = typeof lesson === "string" && /^\d{1,4}$/.test(lesson) ? Number(lesson) : NaN;
  if (typeof bookId !== "string" || !/^[A-Za-z0-9_.-]{1,120}$/.test(bookId) || !Number.isInteger(n)) {
    throw new HttpError(400, "bad_request", "Say which book and lesson.");
  }
  const rows = await query<{ id: string; class_name: string; teacher_name: string; text: string; updated_at: Date }>(
    `select n.id, c.name as class_name, u.name as teacher_name, n.text, n.updated_at
     from class_notes n
     join classes c on c.id = n.class_id
     join class_members m on m.class_id = c.id and m.user_id = $1
     join "user" u on u.id = c.teacher_id
     where n.book_id = $2 and n.lesson = $3
     order by n.updated_at desc limit 50`,
    [user.id, bookId, n],
  );
  return rows.map((r) => ({ id: r.id, className: r.class_name, teacherName: r.teacher_name, text: r.text, updatedAt: r.updated_at.toISOString() }));
}
