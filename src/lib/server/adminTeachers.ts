import { isAdmin } from "./admin";
import { validId } from "./classRules";
import { query, transaction } from "./db";
import { HttpError } from "./httpError";
import type { CurrentUser } from "./session";

export interface AdminTeacher {
  id: string;
  name: string;
  email: string;
  school: string | null;
  subjects: string | null;
  verified: boolean;
  status: "active" | "blocked";
  createdAt: string;
  classes: number;
}

interface Row {
  id: string;
  name: string;
  email: string;
  school: string | null;
  subjects: string | null;
  emailVerified: boolean;
  teacher_status: string | null;
  createdAt: Date;
  classes: number;
}

const toTeacher = (r: Row): AdminTeacher => ({
  id: r.id,
  name: r.name,
  email: r.email,
  school: r.school,
  subjects: r.subjects,
  verified: r.emailVerified,
  status: r.teacher_status === "blocked" ? "blocked" : "active",
  createdAt: r.createdAt.toISOString(),
  classes: Number(r.classes),
});

// Same 404 as a missing route, so the admin area does not show up for anyone else.
function assertAdmin(user: Pick<CurrentUser, "email" | "emailVerified">) {
  if (!isAdmin(user)) throw new HttpError(404, "not_found", "This page could not be found.");
}

const COLUMNS = `u.id, u.name, u.email, u.school, u.subjects, u."emailVerified", u.teacher_status, u."createdAt",
  (select count(*) from classes c where c.teacher_id = u.id)::int as classes`;

export async function listTeachers(user: Pick<CurrentUser, "email" | "emailVerified">): Promise<AdminTeacher[]> {
  assertAdmin(user);
  const rows = await query<Row>(`select ${COLUMNS} from "user" u where u.role = 'teacher' order by u."createdAt" desc limit 1000`, []);
  return rows.map(toTeacher);
}

export async function blockTeacher(user: Pick<CurrentUser, "id" | "email" | "emailVerified">, body: unknown): Promise<AdminTeacher> {
  assertAdmin(user);
  const b = (body ?? {}) as { id?: unknown; action?: unknown };
  if (!validId(b.id) || (b.action !== "block" && b.action !== "unblock")) throw new HttpError(400, "bad_request", "Send a teacher id and block or unblock.");
  if (b.id === user.id) throw new HttpError(400, "bad_request", "You cannot block yourself.");
  const status = b.action === "block" ? "blocked" : "active";
  return transaction(async (tx) => {
    const [row] = await tx<Row>(
      `update "user" u set teacher_status = $2, "updatedAt" = now() where u.id = $1 and u.role = 'teacher' returning ${COLUMNS}`,
      [b.id, status],
    );
    if (!row) throw new HttpError(404, "not_found", "We could not find that teacher.");
    if (status === "blocked") await tx('delete from session where "userId" = $1', [b.id]);
    await tx("insert into audit_log (actor_id, action, target_id) values ($1, $2, $3)", [user.id, `teacher_${b.action}`, b.id]);
    return toTeacher(row);
  });
}
