import { randomUUID } from "node:crypto";
import { createLimiter } from "./classRules";
import { query, transaction, type Tx } from "./db";
import { HttpError } from "./httpError";
import { isUuid, legacyNotes, mergeNotePatch, NOTE_LIMITS, parseNoteInput, type NoteType } from "./notesRules";
import type { CurrentUser } from "./session";

type User = Pick<CurrentUser, "id">;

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

interface NoteRow {
  id: string;
  user_id: string;
  book_id: string;
  lesson: number;
  page: number | null;
  quote: string | null;
  text: string;
  type: NoteType;
  created_at: Date;
  updated_at: Date;
}

const toNote = (r: NoteRow): PersonalNote => ({
  id: r.id,
  bookId: r.book_id,
  lesson: r.lesson,
  page: r.page,
  quote: r.quote,
  text: r.text,
  type: r.type,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

const writeLimit = createLimiter(NOTE_LIMITS.writesPerMinute, 60_000);
const noNote = () => new HttpError(404, "not_found", "We could not find that note.");
const full = (message: string) => new HttpError(409, "limit", message);

function writer(user: User) {
  if (!writeLimit(user.id)) throw new HttpError(429, "limit", "Slow down a little and try again in a minute.");
}

async function lockAndCount(tx: Tx, userId: string, bookId: string) {
  await tx("select pg_advisory_xact_lock(hashtext($1))", [`notes:${userId}`]);
  const [counts] = await tx<{ book: number; total: number }>(
    "select count(*) filter (where book_id = $2)::int as book, count(*)::int as total from notes where user_id = $1",
    [userId, bookId],
  );
  return counts;
}

// The delete claims the rows, so two first GETs at once cannot both copy them.
export async function moveLegacyNotes(userId: string): Promise<number> {
  const [pending] = await query("select 1 from user_state where user_id = $1 and key like 'voxera:mynotes:%' limit 1", [userId]);
  if (!pending) return 0;
  return transaction(async (tx) => {
    const rows = await tx<{ key: string; value: string }>("delete from user_state where user_id = $1 and key like 'voxera:mynotes:%' returning key, value", [userId]);
    let moved = 0;
    for (const row of rows) {
      const notes = legacyNotes(row.key, row.value);
      if (!notes.length) continue;
      const { book, total } = await lockAndCount(tx, userId, notes[0].bookId);
      for (const n of notes.slice(0, Math.max(0, Math.min(NOTE_LIMITS.perBook - book, NOTE_LIMITS.perUser - total - moved)))) {
        await tx(
          "insert into notes (id, user_id, book_id, lesson, page, quote, text, type, created_at, updated_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
          [randomUUID(), userId, n.bookId, n.lesson, n.page, n.quote, n.text, n.type, n.createdAt, n.updatedAt],
        );
        moved++;
      }
    }
    return moved;
  });
}

export async function listNotes(user: User, bookId: string | null): Promise<PersonalNote[]> {
  await moveLegacyNotes(user.id);
  const rows = await query<NoteRow>(
    `select * from notes where user_id = $1 and ($2::text is null or book_id = $2) order by created_at desc limit ${NOTE_LIMITS.perUser}`,
    [user.id, bookId],
  );
  return rows.map(toNote);
}

export async function createNote(user: User, body: unknown): Promise<PersonalNote> {
  writer(user);
  const n = parseNoteInput(body);
  return transaction(async (tx) => {
    if (n.id) {
      const [same] = await tx<NoteRow>("select * from notes where id = $1 and user_id = $2", [n.id, user.id]);
      if (same) return toNote(same);
    }
    const { book, total } = await lockAndCount(tx, user.id, n.bookId);
    if (book >= NOTE_LIMITS.perBook) throw full(`You can keep up to ${NOTE_LIMITS.perBook} notes in one book. Delete some old ones first.`);
    if (total >= NOTE_LIMITS.perUser) throw full("You have too many notes. Delete some old ones first.");
    const insert = (id: string) =>
      tx<NoteRow>(
        `insert into notes (id, user_id, book_id, lesson, page, quote, text, type) values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (id) do nothing returning *`,
        [id, user.id, n.bookId, n.lesson, n.page, n.quote, n.text, n.type],
      );
    let [row] = n.id ? await insert(n.id) : [];
    if (!row) [row] = await insert(randomUUID());
    if (!row) throw new HttpError(503, "server", "We could not save your note. Please try again.");
    return toNote(row);
  });
}

export async function updateNote(user: User, id: string, body: unknown): Promise<PersonalNote> {
  writer(user);
  if (!isUuid(id)) throw noNote();
  return transaction(async (tx) => {
    const [cur] = await tx<NoteRow>("select * from notes where id = $1 and user_id = $2 for update", [id, user.id]);
    if (!cur) throw noNote();
    const f = mergeNotePatch(body, { lesson: cur.lesson, page: cur.page, quote: cur.quote, text: cur.text, type: cur.type });
    const [row] = await tx<NoteRow>(
      "update notes set lesson = $3, page = $4, quote = $5, text = $6, type = $7, updated_at = now() where id = $1 and user_id = $2 returning *",
      [id, user.id, f.lesson, f.page, f.quote, f.text, f.type],
    );
    return toNote(row);
  });
}

export async function deleteNote(user: User, id: string): Promise<void> {
  writer(user);
  if (!isUuid(id)) throw noNote();
  const rows = await query("delete from notes where id = $1 and user_id = $2 returning 1", [id, user.id]);
  if (!rows.length) throw noNote();
}
