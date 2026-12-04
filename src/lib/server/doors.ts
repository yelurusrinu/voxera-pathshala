import { teacherEmailProblem } from "./emailPolicy";
import { cleanUsername, isUsernameEmail, usernameEmail } from "./username";

export const DOOR_HEADER = "x-pathshala-door";
export type Door = "student" | "teacher";

export interface Refusal {
  code: "BLOCKED" | "WRONG_DOOR_TEACHER" | "WRONG_DOOR_STUDENT" | "TEACHER_GOOGLE";
  message: string;
}

export function readDoor(value: string | null | undefined): Door | null {
  return value === "student" || value === "teacher" ? value : null;
}

// Runs after the password is checked, so it never tells a stranger what kind of account an email has.
export function sessionRefusal(user: { role?: unknown; teacher_status?: unknown }, door: Door | null, social: boolean): Refusal | null {
  const teacher = user.role === "teacher";
  if (teacher && user.teacher_status === "blocked") return { code: "BLOCKED", message: "This teacher account is paused. Please contact the Pathshala team." };
  if (teacher && social) return { code: "TEACHER_GOOGLE", message: "Teachers log in with their organization email and password at Pathshala for Teachers." };
  if (teacher && door === "student") return { code: "WRONG_DOOR_TEACHER", message: "This is a teacher account. Please log in at Pathshala for Teachers." };
  if (!teacher && door === "teacher") return { code: "WRONG_DOOR_STUDENT", message: "This is a student account. Please log in on the student page." };
  return null;
}

const MAX_SCHOOL = 120;
const MAX_SUBJECTS = 200;
const line = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

// Shapes every new user row; returns an error message instead of the row when sign-up must be refused.
export function newUserRow<T extends Record<string, unknown>>(data: T, opts: { social: boolean; env?: Record<string, string | undefined> }): T | string {
  const out: Record<string, unknown> = { ...data, teacher_status: null };
  const email = typeof out.email === "string" ? out.email.toLowerCase() : "";
  const role = opts.social ? "student" : out.role === "teacher" ? "teacher" : "student";
  out.role = role;
  if (isUsernameEmail(email) || out.username != null) {
    const name = cleanUsername(out.username);
    if (opts.social || role !== "student" || !name || email !== usernameEmail(name)) return "Sign up with either an email or a username.";
    out.username = name;
    out.emailVerified = true;
  }
  if (role === "teacher") {
    const problem = teacherEmailProblem(email, opts.env);
    if (problem) return problem;
    const school = line(out.school, MAX_SCHOOL);
    if (!school) return "Enter the name of your school or organization.";
    out.school = school;
    out.subjects = line(out.subjects, MAX_SUBJECTS) || null;
    out.teacher_status = "active";
    out.grade = null;
  } else {
    out.school = null;
    out.subjects = null;
  }
  return out as T;
}
