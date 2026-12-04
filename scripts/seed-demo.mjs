import { randomBytes, randomUUID } from "node:crypto";
import { appendFile } from "node:fs/promises";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

if (process.env.NODE_ENV === "production" && process.env.SEED_DEMO !== "1") {
  console.error("Refusing to seed demo accounts in production. Set SEED_DEMO=1 if you really mean it.");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL first (see .env.example), then run pnpm db:migrate and pnpm db:seed.");
  process.exit(1);
}

const ENV_FILE = new URL("../.env.local", import.meta.url);
// Must match USERNAME_EMAIL_DOMAIN in src/lib/server/username.ts and the class code alphabet in db/app.sql.
const USERNAME_DOMAIN = "users.pathshala.invalid";
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const SCIENCE = "ncert-jesc1";
const MATHS = "ncert-jemh1";

const fresh = [];
function setting(name, make) {
  if (process.env[name]) return process.env[name];
  const value = make();
  fresh.push(`${name}=${value}`);
  return value;
}
const password = () => randomBytes(12).toString("base64url");

const people = {
  admin: { email: setting("DEMO_ADMIN_EMAIL", () => "demo-admin@example.test"), password: setting("DEMO_ADMIN_PASSWORD", password), name: "Demo Admin", role: "student" },
  teacher: { email: setting("DEMO_TEACHER_EMAIL", () => "demo-teacher@example.test"), password: setting("DEMO_TEACHER_PASSWORD", password), name: "Meera Iyer", role: "teacher" },
  asha: { email: setting("DEMO_STUDENT1_EMAIL", () => "demo-asha@example.test"), password: setting("DEMO_STUDENT1_PASSWORD", password), name: "Asha Verma", role: "student", grade: 10 },
  kabir: { email: setting("DEMO_STUDENT2_EMAIL", () => "demo-kabir@example.test"), password: setting("DEMO_STUDENT2_PASSWORD", password), name: "Kabir Khan", role: "student", grade: 10 },
};
const ravi = setting("DEMO_STUDENT3_USERNAME", () => "demo_ravi");
people.ravi = { email: `${ravi}@${USERNAME_DOMAIN}`, username: ravi, password: setting("DEMO_STUDENT3_PASSWORD", password), name: "Ravi Kumar", role: "student", grade: 10 };
const wantedCode = setting("DEMO_CLASS_CODE", () => "DEM234");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined });
const client = await pool.connect();
const q = async (text, values = []) => (await client.query(text, values)).rows;
const ago = (days, minutes = 0) => new Date(Date.now() - days * 86_400_000 + minutes * 60_000);

async function upsertUser(p) {
  const teacher = p.role === "teacher";
  const [row] = await q(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role, grade, medium, school, subjects, teacher_status, username)
     values ($1, $2, $3, true, $4, $4, $5, $6, 'English', $7, $8, $9, $10)
     on conflict (email) do update set name = excluded.name, "emailVerified" = true, role = excluded.role, grade = excluded.grade,
       school = excluded.school, subjects = excluded.subjects, teacher_status = excluded.teacher_status, username = excluded.username, "updatedAt" = now()
     returning id`,
    [randomUUID(), p.name, p.email.toLowerCase(), ago(8), p.role, p.grade ?? null, teacher ? "Demo Public School" : null, teacher ? "Science, Mathematics" : null, teacher ? "active" : null, p.username ?? null],
  );
  await q(`delete from account where "userId" = $1 and "providerId" = 'credential'`, [row.id]);
  await q(`insert into account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt") values ($1, $2, 'credential', $2, $3, now(), now())`, [
    randomUUID(),
    row.id,
    await hashPassword(p.password),
  ]);
  return row.id;
}

async function classCode() {
  const [taken] = await q("select 1 from classes where code = $1", [wantedCode]);
  if (!taken && /^[A-HJKMNP-Z2-9]{6}$/.test(wantedCode)) return wantedCode;
  return Array.from(randomBytes(6), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

const quizItems = [
  { q: "Which gas is given off when zinc reacts with dilute sulphuric acid?", options: ["Oxygen", "Hydrogen", "Carbon dioxide", "Nitrogen"], answer: "Hydrogen", chapter: 2 },
  { q: "What is the pH of a neutral solution?", options: ["0", "7", "10", "14"], answer: "7", chapter: 2 },
  { q: "Which of these is a base?", options: ["Vinegar", "Lemon juice", "Baking soda", "Curd"], answer: "Baking soda", chapter: 2 },
  { q: "What colour does blue litmus turn in an acid?", options: ["Red", "Blue", "Green", "Yellow"], answer: "Red", chapter: 2 },
  { q: "Name the acid found in our stomach.", options: ["Acetic acid", "Hydrochloric acid", "Citric acid", "Nitric acid"], answer: "Hydrochloric acid", chapter: 2 },
];
const quizAnswers = [
  { a: "Hydrogen", r: "understood" },
  { a: "7", r: "understood" },
  { a: "Baking soda", r: "understood" },
  { a: "Blue", r: "revise" },
  { a: "Hydrochloric acid", r: "understood" },
];

try {
  await client.query("begin");
  const ids = {};
  for (const [key, p] of Object.entries(people)) ids[key] = await upsertUser(p);
  const students = [ids.asha, ids.kabir, ids.ravi];

  let [cls] = await q("select id, code from classes where teacher_id = $1 and name = '10-A Science'", [ids.teacher]);
  if (!cls) {
    [cls] = await q(
      `insert into classes (id, teacher_id, name, grade, subject, code, book_ids, created_at) values ($1, $2, '10-A Science', 10, 'Science', $3, $4, $5) returning id, code`,
      [randomUUID(), ids.teacher, await classCode(), [SCIENCE, MATHS], ago(7)],
    );
  } else {
    await q("update classes set archived = false, book_ids = $2 where id = $1", [cls.id, [SCIENCE, MATHS]]);
  }
  await q("delete from class_books where class_id = $1 and not (book_id = any($2))", [cls.id, [SCIENCE, MATHS]]);
  for (const book of [SCIENCE, MATHS]) {
    await q("insert into class_books (class_id, book_id, added_at) values ($1, $2, $3) on conflict (class_id, book_id) do update set added_at = least(class_books.added_at, excluded.added_at)", [cls.id, book, ago(7)]);
  }
  for (const s of students) {
    await q("insert into class_members (class_id, user_id, joined_at) values ($1, $2, $3) on conflict (class_id, user_id) do update set joined_at = least(class_members.joined_at, excluded.joined_at)", [cls.id, s, ago(6)]);
  }

  const homework = [
    ["demo-hw-read", SCIENCE, 1, "read", "Read Chapter 1: Chemical Reactions and Equations", 3],
    ["demo-hw-teach", MATHS, 1, "teach", "Go through the worked examples of Chapter 1: Real Numbers", 4],
    ["demo-hw-quiz", SCIENCE, 2, "quiz", "Quiz on Chapter 2: Acids, Bases and Salts", 5],
  ];
  for (const [id, book, lesson, kind, title, dueIn] of homework) {
    await q(
      `insert into assignments (id, class_id, book_id, lesson, kind, title, due_at, created_at) values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (id) do update set class_id = excluded.class_id, book_id = excluded.book_id, lesson = excluded.lesson, kind = excluded.kind,
         title = excluded.title, due_at = excluded.due_at, created_at = excluded.created_at`,
      [id, cls.id, book, lesson, kind, title, ago(-dueIn), ago(5)],
    );
  }
  await q(
    `insert into class_notes (id, class_id, book_id, lesson, text, created_at, updated_at) values ('demo-note-1', $1, $2, 1, $3, $4, $4)
     on conflict (id) do update set class_id = excluded.class_id, text = excluded.text`,
    [cls.id, SCIENCE, "Balance every equation by counting atoms on both sides. Practise with the examples on pages 6 and 7.", ago(5)],
  );
  await q(
    `insert into announcements (id, class_id, text, created_at) values ('demo-announcement-1', $1, $2, $3)
     on conflict (id) do update set class_id = excluded.class_id, text = excluded.text`,
    [cls.id, "Welcome to 10-A Science! Finish the Chapter 1 reading before Friday's lab.", ago(5)],
  );

  for (const table of ["progress", "test_attempts", "doubts", "teach_done"]) {
    await q(`delete from ${table} where user_id = any($1) and book_id = any($2)`, [students, [SCIENCE, MATHS]]);
  }
  await q("insert into progress (user_id, book_id, chapter, furthest, finished, created_at, updated_at) values ($1, $2, 1, 40, true, $3, $3), ($1, $2, 2, 12, false, $4, $4)", [ids.asha, SCIENCE, ago(3), ago(1, -30)]);
  await q("insert into progress (user_id, book_id, chapter, furthest, finished, created_at, updated_at) values ($1, $2, 1, 18, false, $3, $3)", [ids.kabir, SCIENCE, ago(2)]);
  await q("insert into teach_done (user_id, book_id, chapter, unit_id, done_at) values ($1, $2, 1, 'example-1', $3), ($1, $2, 1, 'example-2', $3)", [ids.asha, MATHS, ago(2)]);
  const score = quizItems.filter((it, i) => quizAnswers[i].a === it.answer).length;
  await q(
    `insert into test_attempts (id, user_id, book_id, chapter, kind, status, items, answers, score, total, started_at, finished_at)
     values ($1, $2, $3, 2, 'quiz', 'done', $4, $5, $6, $7, $8, $9)`,
    [randomUUID(), ids.asha, SCIENCE, JSON.stringify(quizItems), JSON.stringify(quizAnswers), score, quizItems.length, ago(1), ago(1, 12)],
  );
  await q(
    "insert into doubts (id, user_id, book_id, chapter, source, question, answer, created_at) values ($1, $2, $3, 2, 'lesson', $4, $5, $6)",
    [
      randomUUID(),
      ids.asha,
      SCIENCE,
      "Why does blue litmus turn red in an acid but not in a base?",
      "Litmus is a dye that changes colour with acids and bases. Acids turn blue litmus red; bases turn red litmus blue, so a base leaves blue litmus blue.",
      ago(1, 20),
    ],
  );
  await client.query("commit");
  if (fresh.length) await appendFile(ENV_FILE, `\n# Demo accounts made by pnpm db:seed (local only)\n${fresh.join("\n")}\n`);
  console.log(`Demo data is ready. Logins are in ${ENV_FILE.pathname} (DEMO_* lines).`);
} catch (err) {
  await client.query("rollback").catch(() => {});
  console.error("Seeding failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
