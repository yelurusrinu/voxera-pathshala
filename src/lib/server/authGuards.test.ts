import { describe, expect, it } from "vitest";
import { isLockedOut, isWrongPassword, LOCKOUT, loginKey, removeSquattingTeacher, type FailureStore } from "./authGuards";

describe("per-account login lockout", () => {
  it("keys by the username or email, case-insensitive, never storing the plain value", () => {
    const a = loginKey("/sign-in/username", { username: "Ravi_7" }, "s");
    expect(a).toBe(loginKey("/sign-in/username", { username: " ravi_7 " }, "s"));
    expect(a).not.toContain("ravi");
    expect(loginKey("/sign-in/email", { email: "x@y.in" }, "s")).not.toBe(loginKey("/sign-in/email", { email: "x@y.in" }, "t"));
    expect(loginKey("/sign-up/email", { email: "x@y.in" }, "s")).toBeNull();
    expect(loginKey("/sign-in/username", {}, "s")).toBeNull();
  });
  it("locks after the limit inside the window", async () => {
    const hits: Date[] = [];
    const store: FailureStore = { count: async (_k, since) => hits.filter((d) => d > since).length, record: async (_k, at) => void hits.push(at) };
    const now = Date.now();
    for (let i = 0; i < LOCKOUT.max - 1; i++) await store.record("k", new Date(now));
    expect(await isLockedOut(store, "k", now)).toBe(false);
    await store.record("k", new Date(now));
    expect(await isLockedOut(store, "k", now)).toBe(true);
    expect(await isLockedOut(store, "k", now + LOCKOUT.windowMs + 1)).toBe(false);
  });
  it("counts only wrong-password answers", () => {
    expect(isWrongPassword({ statusCode: 401 })).toBe(true);
    expect(isWrongPassword({ statusCode: 403 })).toBe(false);
    expect(isWrongPassword({ token: "x" })).toBe(false);
  });
});

describe("unverified teacher squatting an email", () => {
  it("deletes only an unverified teacher row with no classes", async () => {
    const calls: { text: string; values?: unknown[] }[] = [];
    const run = async (text: string, values?: unknown[]) => (calls.push({ text, values }), [{ id: "u9" }]);
    expect(await removeSquattingTeacher(run, " Head@School.edu.in ")).toBe("u9");
    expect(calls[0].text).toMatch(/role = 'teacher'/);
    expect(calls[0].text).toMatch(/not u."emailVerified"/);
    expect(calls[0].text).toMatch(/not exists \(select 1 from classes/);
    expect(calls[0].values).toEqual(["Head@School.edu.in"]);
    expect(await removeSquattingTeacher(run, 42)).toBeNull();
    expect(calls).toHaveLength(1);
  });
});
