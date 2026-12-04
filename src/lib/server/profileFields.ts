export type Medium = "English" | "Hindi";
export type Role = "student" | "teacher";

export const MIN_GRADE = 6;
export const MAX_GRADE = 12;
export const MAX_NAME = 60;

export function cleanGrade(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return Number.isInteger(n) && (n as number) >= MIN_GRADE && (n as number) <= MAX_GRADE ? (n as number) : null;
}

export function cleanMedium(value: unknown): Medium {
  return value === "Hindi" ? "Hindi" : "English";
}

export function cleanRole(value: unknown): Role {
  return value === "teacher" ? "teacher" : "student";
}

export function cleanName(value: unknown): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME) : "";
}

export interface ProfilePatch {
  name?: string;
  grade?: number | null;
  medium?: Medium;
  role?: Role;
  school?: string;
  subjects?: string | null;
}

const cleanLine = (value: unknown, max: number) =>
  typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

export function parseProfilePatch(body: unknown): ProfilePatch | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Send the changes as a JSON object.";
  const b = body as Record<string, unknown>;
  const patch: ProfilePatch = {};
  if ("name" in b) {
    const name = cleanName(b.name);
    if (!name) return "Your name cannot be empty.";
    patch.name = name;
  }
  if ("grade" in b) {
    if (b.grade === null) patch.grade = null;
    else {
      const grade = cleanGrade(b.grade);
      if (grade === null) return `Class must be a whole number from ${MIN_GRADE} to ${MAX_GRADE}.`;
      patch.grade = grade;
    }
  }
  if ("medium" in b) {
    if (b.medium !== "English" && b.medium !== "Hindi") return "Medium must be English or Hindi.";
    patch.medium = b.medium;
  }
  if ("role" in b) {
    if (b.role !== "student" && b.role !== "teacher") return "Choose student or teacher.";
    patch.role = b.role;
  }
  if ("school" in b) {
    const school = cleanLine(b.school, 120);
    if (!school) return "Enter the name of your school or organization.";
    patch.school = school;
  }
  if ("subjects" in b) patch.subjects = cleanLine(b.subjects, 200) || null;
  if (Object.keys(patch).length === 0) return "Nothing to change.";
  return patch;
}

// Applied by Better Auth hooks to every user write, including direct calls to /api/auth/update-user.
export function sanitizeUserWrite<T extends Record<string, unknown>>(data: T): T {
  const out: Record<string, unknown> = { ...data };
  if ("grade" in out) out.grade = cleanGrade(out.grade);
  if ("medium" in out) out.medium = cleanMedium(out.medium);
  if ("role" in out) out.role = cleanRole(out.role);
  delete out.teacher_status;
  if (typeof out.school === "string") out.school = cleanLine(out.school, 120) || null;
  if (typeof out.subjects === "string") out.subjects = cleanLine(out.subjects, 200) || null;
  if ("name" in out) out.name = cleanName(out.name) || "Student";
  if ("image" in out && out.image != null) {
    const ok = typeof out.image === "string" && out.image.length <= 2048 && /^https:\/\//.test(out.image);
    out.image = ok ? out.image : null;
  }
  return out as T;
}
