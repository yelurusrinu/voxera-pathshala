import { createHash } from "node:crypto";
import { HttpError } from "./httpError";

export const JOIN_LIMITS = { perUser: 10, perIp: 30, global: 500, windowMs: 10 * 60_000 };

export interface JoinCounts {
  user: number;
  ip: number;
  global: number;
}

export interface JoinAttemptStore {
  counts(userId: string, ip: string | null, since: Date): Promise<JoinCounts>;
  recordFailure(userId: string, ip: string | null, at: Date): Promise<void>;
}

export function clientIp(headers: Headers, trustProxy: boolean): string | null {
  if (!trustProxy) return null;
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first && first.length <= 64 ? first : null;
}

export function ipKey(ip: string | null, secret: string): string | null {
  return ip ? createHash("sha256").update(`${secret}:${ip}`).digest("hex").slice(0, 32) : null;
}

export async function assertJoinAllowed(store: JoinAttemptStore, userId: string, ip: string | null, now: Date = new Date()) {
  const c = await store.counts(userId, ip, new Date(now.getTime() - JOIN_LIMITS.windowMs));
  if (c.user >= JOIN_LIMITS.perUser || (ip !== null && c.ip >= JOIN_LIMITS.perIp)) {
    throw new HttpError(429, "limit", "Too many wrong codes. Wait 10 minutes, then check the code with your teacher and try again.");
  }
  if (c.global >= JOIN_LIMITS.global) throw new HttpError(429, "limit", "Joining classes is busy right now. Try again in a few minutes.");
}

export async function guardedJoin<T>(store: JoinAttemptStore, userId: string, ip: string | null, attempt: () => Promise<T>, now: () => Date = () => new Date()): Promise<T> {
  await assertJoinAllowed(store, userId, ip, now());
  try {
    return await attempt();
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) await store.recordFailure(userId, ip, now());
    throw err;
  }
}
