import { describe, expect, it } from "vitest";
import { dueLabel, hasNewAnnouncement, homeworkSummary, joinErrorText, normalizeCode, parseDeepLink, sortHomework, type Assignment } from "./classes";

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const now = at(2026, 12, 4);

describe("normalizeCode", () => {
  it("uppercases, drops spaces and symbols, caps at 6", () => {
    expect(normalizeCode(" ab c-d2 3xyz ")).toBe("ABCD23");
    expect(normalizeCode("")).toBe("");
  });
});

describe("dueLabel", () => {
  const label = (d: number, h = 9) => dueLabel(new Date(2026, 11, d, h).toISOString(), now);
  it("speaks in plain days", () => {
    expect(label(4, 23).text).toBe("Due today");
    expect(label(5).text).toBe("Due tomorrow");
    expect(label(8).text).toBe("Due in 4 days");
    expect(label(3).text).toBe("Was due yesterday");
    expect(label(1)).toEqual({ text: "Was due 3 days ago", tone: "late" });
    expect(label(20).text).toMatch(/^Due 20 Dec/);
  });
  it("is quiet without a date", () => {
    expect(dueLabel(undefined, now)).toEqual({ text: "", tone: "none" });
    expect(dueLabel("nope", now).tone).toBe("none");
  });
});

describe("sortHomework", () => {
  const a = (id: string, done: boolean, dueAt?: string): Assignment => ({ id, classId: "c", className: "8A", bookId: "b", lesson: 1, kind: "read", title: id, dueAt, done });
  it("puts open work first, soonest due first", () => {
    const ids = sortHomework([a("d", true, "2026-12-01"), a("n", false), a("s", false, "2026-12-05"), a("l", false, "2026-12-09")]).map((x) => x.id);
    expect(ids).toEqual(["s", "l", "n", "d"]);
  });
});

describe("joinErrorText", () => {
  it("never leaks codes", () => {
    expect(joinErrorText(404)).toMatch(/could not find/);
    expect(joinErrorText(500)).toMatch(/Something went wrong/);
  });
});

describe("parseDeepLink", () => {
  it("reads book, lesson and teach", () => {
    expect(parseDeepLink("?book=ncert-jemh1&lesson=4&teach=3")).toEqual({ book: "ncert-jemh1", lesson: 4, teach: "3" });
    expect(parseDeepLink("?book=ncert-jemh1")).toEqual({ book: "ncert-jemh1" });
  });
  it("ignores junk", () => {
    expect(parseDeepLink("")).toBeNull();
    expect(parseDeepLink("?lesson=2")).toBeNull();
    expect(parseDeepLink("?book=x&lesson=abc")).toEqual({ book: "x" });
    expect(parseDeepLink("?book=x&lesson=0&teach=")).toEqual({ book: "x" });
  });
});

describe("announcements and class summary", () => {
  it("flags announcements newer than the last seen time", () => {
    const list = [{ createdAt: "2026-12-03T10:00:00Z" }];
    expect(hasNewAnnouncement(list, 0)).toBe(true);
    expect(hasNewAnnouncement(list, Date.parse("2026-12-03T10:00:00Z"))).toBe(false);
    expect(hasNewAnnouncement([], 0)).toBe(false);
  });

  it("counts open homework and names the nearest due date", () => {
    const hw = (id: string, done: boolean, dueAt?: string): Assignment => ({ id, classId: "c", className: "8A", bookId: "ncert-jemh1", lesson: 1, kind: "read", title: id, dueAt, done });
    const sum = homeworkSummary([hw("a", true), hw("b", false, new Date(at(2026, 12, 6)).toISOString()), hw("c", false)], now);
    expect(sum.open).toBe(2);
    expect(sum.due.text).toBe("Due in 2 days");
  });
});
