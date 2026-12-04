import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { auth } from "./auth";
import { cleanGrade, cleanMedium, type Medium } from "./profileFields";

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  grade: number | null;
  medium: Medium;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function toCurrentUser(user: { id: string; email: string; name?: string | null; grade?: unknown; medium?: unknown }): CurrentUser {
  return { id: user.id, email: user.email, name: user.name ?? "", grade: cleanGrade(user.grade), medium: cleanMedium(user.medium) };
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
