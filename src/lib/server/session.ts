import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { auth } from "./auth";
import { HttpError } from "./httpError";
import { isUsernameEmail } from "./username";
import { cleanGrade, cleanMedium, cleanRole, type Medium, type Role } from "./profileFields";

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  grade: number | null;
  medium: Medium;
  role: Role;
  emailVerified: boolean;
  username: string | null;
  hasEmail: boolean;
  school: string | null;
  subjects: string | null;
  teacherStatus: TeacherStatus | null;
}

export type TeacherStatus = "active" | "blocked";

interface UserSource {
  id: string;
  email: string;
  name?: string | null;
  grade?: unknown;
  medium?: unknown;
  role?: unknown;
  emailVerified?: unknown;
  username?: unknown;
  school?: unknown;
  subjects?: unknown;
  teacher_status?: unknown;
}

const text = (v: unknown) => (typeof v === "string" && v ? v : null);

export { HttpError };

export function toCurrentUser(user: UserSource): CurrentUser {
  const hasEmail = !isUsernameEmail(user.email);
  const role = cleanRole(user.role);
  return {
    id: user.id,
    email: hasEmail ? user.email : "",
    name: user.name ?? "",
    grade: cleanGrade(user.grade),
    medium: cleanMedium(user.medium),
    role,
    emailVerified: user.emailVerified === true,
    username: text(user.username),
    hasEmail,
    school: role === "teacher" ? text(user.school) : null,
    subjects: role === "teacher" ? text(user.subjects) : null,
    teacherStatus: role === "teacher" ? (user.teacher_status === "blocked" ? "blocked" : "active") : null,
  };
}

export async function currentUser(source?: Request | Headers): Promise<CurrentUser | null> {
  if (!process.env.DATABASE_URL) return null;
  const h = source instanceof Request ? source.headers : (source ?? (await headers()));
  const session = await auth.api.getSession({ headers: h });
  return session ? toCurrentUser(session.user) : null;
}

export const authFailure = () => Response.json({ error: "Please log in.", code: "auth" }, { status: 401 });

export async function requireUser(request: Request): Promise<CurrentUser | Response> {
  try {
    return (await currentUser(request)) ?? authFailure();
  } catch (err) {
    unstable_rethrow(err);
    console.error("session check failed", err instanceof Error ? err.message : err);
    return Response.json({ error: "Sign-in is not available right now. Try again in a moment.", code: "server" }, { status: 503 });
  }
}

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export const crossOrigin = () => Response.json({ error: "Cross-origin requests are not allowed.", code: "forbidden" }, { status: 403 });

export function errorResponse(err: unknown): Response {
  unstable_rethrow(err);
  if (err instanceof HttpError) return Response.json({ code: err.code, error: err.message }, { status: err.status });
  console.error("request failed", err instanceof Error ? err.message : err);
  return Response.json({ code: "server", error: "Something went wrong. Please try again." }, { status: 500 });
}
