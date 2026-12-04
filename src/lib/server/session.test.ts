import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("./auth", () => ({ auth: { api: { getSession } } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { requireUser, toCurrentUser } from "./session";
import { validImportToken } from "./importToken";

const req = () => new Request("http://localhost/api/x", { headers: { cookie: "better-auth.session_token=t" } });

beforeEach(() => {
  getSession.mockReset();
  vi.stubEnv("DATABASE_URL", "postgres://fake");
});
afterEach(() => vi.unstubAllEnvs());

describe("requireUser", () => {
  it("answers 401 with code auth when there is no session", async () => {
    getSession.mockResolvedValueOnce(null);
    const res = await requireUser(req());
    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(401);
    expect(await (res as Response).json()).toEqual({ error: "Please log in.", code: "auth" });
  });

  it("returns the user with only the contract fields", async () => {
    getSession.mockResolvedValueOnce({ user: { id: "u1", email: "a@example.test", name: "Asha", grade: 9, medium: "Hindi", image: "x", role: "admin" } });
    expect(await requireUser(req())).toEqual({ id: "u1", email: "a@example.test", name: "Asha", grade: 9, medium: "Hindi", role: "student", emailVerified: false, username: null, hasEmail: true, school: null, subjects: null, teacherStatus: null });
    expect(getSession.mock.calls[0][0].headers.get("cookie")).toContain("session_token");
  });

  it("answers 503 without leaking details when the session store fails", async () => {
    getSession.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:5432"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = (await requireUser(req())) as Response;
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("ECONNREFUSED");
  });

  it("treats a missing DATABASE_URL as signed out", async () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(((await requireUser(req())) as Response).status).toBe(401);
    expect(getSession).not.toHaveBeenCalled();
  });
});

describe("toCurrentUser", () => {
  it("normalises bad stored values", () => {
    expect(toCurrentUser({ id: "u", email: "e", name: null, grade: 4, medium: null })).toMatchObject({ id: "u", email: "e", name: "", grade: null, medium: "English", role: "student" });
    expect(toCurrentUser({ id: "u", email: "kid_1@users.pathshala.invalid", username: "kid_1", emailVerified: true })).toMatchObject({ email: "", hasEmail: false, username: "kid_1" });
    expect(toCurrentUser({ id: "u", email: "t@school.test", role: "teacher", teacher_status: "blocked", school: "DPS" })).toMatchObject({ teacherStatus: "blocked", school: "DPS" });
  });
});

describe("validImportToken", () => {
  it("needs a configured token of 16+ characters and an exact match", () => {
    expect(validImportToken("a".repeat(16), "a".repeat(16))).toBe(true);
    expect(validImportToken("a".repeat(16), "b".repeat(16))).toBe(false);
    expect(validImportToken("short", "short")).toBe(false);
    expect(validImportToken(null, "a".repeat(16))).toBe(false);
    expect(validImportToken("a".repeat(16), undefined)).toBe(false);
  });
});
