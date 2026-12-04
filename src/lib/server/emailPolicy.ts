import { USERNAME_EMAIL_DOMAIN } from "./username";

export const FREE_PROVIDER_NAMES = [
  "gmail", "googlemail", "yahoo", "ymail", "outlook", "hotmail", "live", "msn", "icloud", "me", "aol",
  "proton", "protonmail", "zoho", "gmx", "yandex", "rediffmail",
];
export const FREE_PROVIDER_DOMAINS = ["mail.com", "pm.me"];

type Env = Record<string, string | undefined>;

const list = (value: string | undefined) => (value ?? "").split(",").map((s) => s.trim().toLowerCase().replace(/^@/, "")).filter(Boolean);

export function emailDomain(email: unknown): string | null {
  if (typeof email !== "string") return null;
  const at = email.lastIndexOf("@");
  const domain = at > 0 ? email.slice(at + 1).trim().toLowerCase() : "";
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain) ? domain : null;
}

const within = (domain: string, base: string) => domain === base || domain.endsWith(`.${base}`);

export function teacherEmailProblem(email: unknown, env: Env = process.env): string | null {
  const domain = emailDomain(email);
  if (!domain || domain === USERNAME_EMAIL_DOMAIN) return "Enter your school or organization email.";
  const allow = list(env.TEACHER_EMAIL_DOMAINS);
  if (allow.length) return allow.some((d) => within(domain, d)) ? null : "Use the email your school or organization gave you.";
  const names = new Set([...FREE_PROVIDER_NAMES, ...list(env.TEACHER_EMAIL_BLOCKLIST).filter((d) => !d.includes("."))]);
  const domains = [...FREE_PROVIDER_DOMAINS, ...list(env.TEACHER_EMAIL_BLOCKLIST).filter((d) => d.includes("."))];
  const labels = domain.split(".").slice(0, -1);
  if (labels.some((l) => names.has(l)) || domains.some((d) => within(domain, d))) {
    return "Teacher accounts need a school or organization email, not a personal one like Gmail or Yahoo.";
  }
  return null;
}
