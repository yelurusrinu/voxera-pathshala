import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields, usernameClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  plugins: [
    usernameClient(),
    inferAdditionalFields({
      user: {
        grade: { type: "number", required: false },
        medium: { type: "string", required: false },
        role: { type: "string", required: false },
        school: { type: "string", required: false },
        subjects: { type: "string", required: false },
        teacher_status: { type: "string", required: false, input: false },
      },
    }),
  ],
});

export const { useSession, signIn, signUp, signOut, requestPasswordReset, resetPassword } = authClient;

// Must match DOOR_HEADER and USERNAME_EMAIL_DOMAIN in src/lib/server/doors.ts and username.ts.
const DOOR_HEADER = "x-pathshala-door";
const USERNAME_EMAIL_DOMAIN = "users.pathshala.invalid";

export type AuthResult = { ok: true; role: "student" | "teacher" } | { ok: false; code: string; message: string; status?: number };

type BetterAuthError = { code?: string; message?: string; status?: number } | null | undefined;

const fail = (error: NonNullable<BetterAuthError>): AuthResult => ({ ok: false, code: error.code ?? "", message: error.message ?? "", status: error.status });
const roleOf = (data: unknown) => ((data as { user?: { role?: unknown } } | null)?.user?.role === "teacher" ? "teacher" : "student");
const door = (d: "student" | "teacher") => ({ headers: { [DOOR_HEADER]: d } });

export async function signInStudent(login: string, password: string): Promise<AuthResult> {
  const id = login.trim();
  const { data, error } = id.includes("@")
    ? await signIn.email({ email: id, password, fetchOptions: door("student") })
    : await signIn.username({ username: id.toLowerCase(), password, fetchOptions: door("student") });
  return error ? fail(error) : { ok: true, role: roleOf(data) };
}

export async function signInTeacher(email: string, password: string): Promise<AuthResult> {
  const { data, error } = await signIn.email({ email: email.trim(), password, fetchOptions: door("teacher") });
  return error ? fail(error) : { ok: true, role: roleOf(data) };
}

export async function signUpStudent(input: {
  name: string;
  password: string;
  grade: number;
  medium: "English" | "Hindi";
  email?: string;
  username?: string;
  callbackURL?: string;
}): Promise<AuthResult & { needsVerification?: boolean }> {
  const base = { name: input.name.trim(), password: input.password, grade: input.grade, medium: input.medium, role: "student" };
  if (input.username) {
    const username = input.username.trim().toLowerCase();
    const { error } = await signUp.email({ ...base, email: `${username}@${USERNAME_EMAIL_DOMAIN}`, username });
    if (error) return fail(error);
    return signInStudent(username, input.password);
  }
  const { data, error } = await signUp.email({ ...base, email: (input.email ?? "").trim(), callbackURL: input.callbackURL ?? "/verified" });
  if (error) return fail(error);
  return { ok: true, role: "student", needsVerification: !(data as { token?: string | null } | null)?.token };
}

export async function signUpTeacher(input: { name: string; email: string; password: string; school: string; subjects: string }): Promise<AuthResult & { needsVerification?: boolean }> {
  const { data, error } = await signUp.email({
    name: input.name.trim(),
    email: input.email.trim(),
    password: input.password,
    role: "teacher",
    school: input.school.trim(),
    subjects: input.subjects.trim(),
    callbackURL: "/verified?as=teacher",
  });
  if (error) return fail(error);
  return { ok: true, role: "teacher", needsVerification: !(data as { token?: string | null } | null)?.token };
}

// Always resolves: over the rate limit or for an unknown email the page shows the same "sent" message.
export async function resendVerification(email: string, as: "student" | "teacher" = "student"): Promise<void> {
  await authClient
    .sendVerificationEmail({ email: email.trim(), callbackURL: as === "teacher" ? "/verified?as=teacher" : "/verified" })
    .catch(() => undefined);
}

let providers: Promise<{ google: boolean }> | null = null;

export async function googleEnabled(): Promise<boolean> {
  providers ??= fetch("/api/auth/providers")
    .then((r) => (r.ok ? (r.json() as Promise<{ google: boolean }>) : { google: false }))
    .catch(() => {
      providers = null;
      return { google: false };
    });
  return (await providers).google === true;
}

const ORIGIN = "http://pathshala.invalid";

export function safeNext(next: string | null | undefined, fallback = "/library"): string {
  if (!next || !next.startsWith("/")) return fallback;
  try {
    const url = new URL(next, ORIGIN);
    const path = url.pathname + url.search + url.hash;
    return url.origin === ORIGIN && !/^\/[/\\]/.test(path) ? path : fallback;
  } catch {
    return fallback;
  }
}
