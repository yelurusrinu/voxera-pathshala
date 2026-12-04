// Username students have no inbox; Better Auth still needs a unique email, so they get one on a reserved .invalid domain that is never mailed.
export const USERNAME_EMAIL_DOMAIN = "users.pathshala.invalid";
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

const RESERVED = new Set(["admin", "administrator", "root", "support", "teacher", "pathshala", "voxera", "help", "system"]);

export function cleanUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().toLowerCase();
  if (name.length < USERNAME_MIN || name.length > USERNAME_MAX || !/^[a-z0-9_]+$/.test(name) || RESERVED.has(name)) return null;
  return name;
}

export const usernameEmail = (username: string) => `${username}@${USERNAME_EMAIL_DOMAIN}`;

export const isUsernameEmail = (email: unknown) => typeof email === "string" && email.toLowerCase().endsWith(`@${USERNAME_EMAIL_DOMAIN}`);
