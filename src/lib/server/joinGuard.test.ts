import { describe, expect, it } from "vitest";
import { HttpError } from "./httpError";
import { assertJoinAllowed, clientIp, guardedJoin, ipKey, JOIN_LIMITS, type JoinAttemptStore } from "./joinGuard";

function fakeStore() {
  const rows: { userId: string; ip: string | null; at: number }[] = [];
  const store: JoinAttemptStore = {
    async counts(userId, ip, since) {
      const recent = rows.filter((r) => r.at > since.getTime());
      return { user: recent.filter((r) => r.userId === userId).length, ip: ip ? recent.filter((r) => r.ip === ip).length : 0, global: recent.length };
    },
    async recordFailure(userId, ip, at) {
      rows.push({ userId, ip, at: at.getTime() });
    },
  };
  return { store, rows };
}

const notFound = () => Promise.reject(new HttpError(404, "not_found", "No class"));
const status = (p: Promise<unknown>) => p.then(() => 200, (e: HttpError) => e.status);

describe("join guard", () => {
  it("blocks a user after 10 failed codes and lets them in again after the window", async () => {
    const { store } = fakeStore();
    let t = Date.UTC(2026, 0, 1);
    const now = () => new Date(t);
    for (let i = 0; i < JOIN_LIMITS.perUser; i++) expect(await status(guardedJoin(store, "u1", null, notFound, now))).toBe(404);
    expect(await status(guardedJoin(store, "u1", null, async () => "ok", now))).toBe(429);
    expect(await status(guardedJoin(store, "u2", null, async () => "ok", now))).toBe(200);
    t += JOIN_LIMITS.windowMs + 1;
    expect(await guardedJoin(store, "u1", null, async () => "ok", now)).toBe("ok");
  });

  it("only failures count", async () => {
    const { store, rows } = fakeStore();
    for (let i = 0; i < 20; i++) await guardedJoin(store, "u1", "ip", async () => "ok");
    expect(rows).toHaveLength(0);
    await status(guardedJoin(store, "u1", "ip", () => Promise.reject(new HttpError(409, "full", "full"))));
    expect(rows).toHaveLength(0);
  });

  it("limits one IP across many accounts", async () => {
    const { store } = fakeStore();
    for (let i = 0; i < JOIN_LIMITS.perIp; i++) await status(guardedJoin(store, `u${i}`, "1.2.3.4", notFound));
    expect(await status(guardedJoin(store, "fresh", "1.2.3.4", async () => 1))).toBe(429);
    expect(await status(guardedJoin(store, "fresh", "5.6.7.8", async () => 1))).toBe(200);
    expect(await status(guardedJoin(store, "fresh", null, async () => 1))).toBe(200);
  });

  it("stops everyone at the global ceiling", async () => {
    const { store } = fakeStore();
    const at = new Date();
    for (let i = 0; i < JOIN_LIMITS.global; i++) await store.recordFailure(`u${i}`, `ip${i}`, at);
    await expect(assertJoinAllowed(store, "new", "new-ip", at)).rejects.toMatchObject({ status: 429 });
  });
});

describe("clientIp", () => {
  const h = new Headers({ "x-forwarded-for": " 9.9.9.9 , 10.0.0.1" });
  it("uses the first forwarded hop only behind a trusted proxy", () => {
    expect(clientIp(h, true)).toBe("9.9.9.9");
    expect(clientIp(h, false)).toBeNull();
    expect(clientIp(new Headers(), true)).toBeNull();
  });
  it("hashes the IP so the raw address is not stored", () => {
    expect(ipKey("9.9.9.9", "s")).toMatch(/^[0-9a-f]{32}$/);
    expect(ipKey("9.9.9.9", "s")).not.toBe(ipKey("9.9.9.9", "t"));
    expect(ipKey(null, "s")).toBeNull();
  });
});
