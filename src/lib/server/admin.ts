type Env = Record<string, string | undefined>;

export function adminEmails(env: Env = process.env): Set<string> {
  return new Set((env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
}

export function isAdmin(user: { email?: string | null; emailVerified?: boolean | null } | null | undefined, env: Env = process.env): boolean {
  return !!user?.email && user.emailVerified === true && adminEmails(env).has(user.email.toLowerCase());
}
