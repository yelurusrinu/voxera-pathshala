import { createHmac } from "node:crypto";

export const LOCKOUT = { max: 10, windowMs: 15 * 60_000 };

export interface FailureStore {
  count(key: string, since: Date): Promise<number>;
  record(key: string, at: Date): Promise<void>;
}

export function loginKey(path: string, body: unknown, secret: string): string | null {
  const b = (body ?? {}) as { username?: unknown; email?: unknown };
  const id = path === "/sign-in/username" ? b.username : path === "/sign-in/email" ? b.email : null;
  if (typeof id !== "string" || !id.trim()) return null;
  return createHmac("sha256", secret).update(`${path}:${id.trim().toLowerCase()}`).digest("base64url");
}

export async function isLockedOut(store: FailureStore, key: string, now = Date.now()): Promise<boolean> {
  return (await store.count(key, new Date(now - LOCKOUT.windowMs))) >= LOCKOUT.max;
}

export const isWrongPassword = (returned: unknown) =>
  !!returned && typeof returned === "object" && (returned as { statusCode?: unknown }).statusCode === 401;

type Run = (text: string, values?: unknown[]) => Promise<{ id: string }[]>;

// Unverified teachers cannot sign in, so a row with no classes can only be a squatter or an abandoned sign-up; the mailbox owner wins.
export async function removeSquattingTeacher(run: Run, email: unknown): Promise<string | null> {
  if (typeof email !== "string" || !email.includes("@")) return null;
  const [gone] = await run(
    `delete from "user" u where lower(u.email) = lower($1) and u.role = 'teacher' and not u."emailVerified"
       and not exists (select 1 from classes c where c.teacher_id = u.id) returning u.id`,
    [email.trim()],
  );
  return gone?.id ?? null;
}
