import { describe, expect, it, vi } from "vitest";
import {
  canManage,
  CODE_ALPHABET,
  createLimiter,
  newClassCode,
  normalizeCode,
  parseAssignmentInput,
  parseAssignmentPatch,
  parseClassInput,
  parseClassPatch,
  parseEndsOn,
  classEnded,
  dayText,
  parseNoteInput,
  assertTeacher,
  parseBookIds,
  assertStudent,
  validId,
} from "./classRules";
import { HttpError } from "./httpError";

const fails = (fn: () => unknown, status = 400) => {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(status);
    return;
  }
  throw new Error("expected a failure");
};

describe("join codes", () => {
  it("are 6 characters from the alphabet without look-alikes", () => {
    for (let i = 0; i < 200; i++) expect(newClassCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(CODE_ALPHABET).not.toMatch(/[01ILO]/);
  });

  it("uses the injected picker", () => {
    expect(newClassCode(() => 0)).toBe("AAAAAA");
    expect(newClassCode((n) => n - 1)).toBe("999999");
  });

  it("normalises what students type", () => {
    expect(normalizeCode(" abc-def ")).toBe("ABCDEF");
    expect(normalizeCode("ab cd 23")).toBe("ABCD23");
    expect(normalizeCode("ABCDE0")).toBeNull();
    expect(normalizeCode("ABCDE")).toBeNull();
    expect(normalizeCode(42)).toBeNull();
    expect(normalizeCode("A".repeat(100))).toBeNull();
  });
});

describe("class input", () => {
  it("cleans name, grade and subject", () => {
    expect(parseClassInput({ name: "  8B \n Maths ", grade: "8", subject: "", bookIds: ["ncert-hegp1"] })).toEqual({
      name: "8B Maths",
      grade: 8,
      subject: "Mathematics",
      bookIds: ["ncert-hegp1"],
    });
    fails(() => parseClassInput({ name: "", grade: 8, bookIds: ["ncert-hegp1"] }));
    fails(() => parseClassInput({ name: "x", grade: 13, bookIds: ["ncert-hegp1"] }));
    fails(() => parseClassInput([]));
    expect(parseClassInput({ name: "x".repeat(200), grade: 6, bookIds: ["ncert-fegp1"] }).name).toHaveLength(60);
  });

  it("needs 1 to 3 NCERT books of the class grade", () => {
    fails(() => parseClassInput({ name: "x", grade: 8 }));
    fails(() => parseClassInput({ name: "x", grade: 8, bookIds: [] }));
    fails(() => parseClassInput({ name: "x", grade: 8, bookIds: ["ncert-fegp1"] }));
    fails(() => parseClassInput({ name: "x", grade: 8, bookIds: ["ncert-hegp1", "ncert-hegp2", "ncert-x", "ncert-y"] }));
    expect(parseBookIds(["ncert-hegp1", "ncert-hegp1", "ncert-hegp2"], 8)).toEqual(["ncert-hegp1", "ncert-hegp2"]);
  });

  it("keeps homework and notes inside the class books", () => {
    const body = { bookId: "ncert-hegp2", lesson: 1, kind: "read" };
    fails(() => parseAssignmentInput(body, 8, Date.now(), ["ncert-hegp1"]));
    expect(parseAssignmentInput(body, 8, Date.now(), ["ncert-hegp2"]).bookId).toBe("ncert-hegp2");
    fails(() => parseNoteInput({ bookId: "ncert-hegp2", lesson: 1, text: "hi" }, ["ncert-hegp1"]));
  });

  it("patches only known fields", () => {
    expect(parseClassPatch({ archived: true })).toEqual({ archived: true });
    fails(() => parseClassPatch({ archived: "yes" }));
    fails(() => parseClassPatch({ teacher_id: "x" }));
  });
});

describe("assignment input", () => {
  const now = Date.UTC(2026, 11, 4);
  it("accepts an NCERT book of the class grade", () => {
    const a = parseAssignmentInput({ bookId: "ncert-fecu1", lesson: 2, kind: "quiz", dueAt: "2026-12-10" }, 6, now);
    expect(a).toMatchObject({ bookId: "ncert-fecu1", lesson: 2, kind: "quiz", unitId: null });
    expect(a.title).toBe("Quiz on Chapter 2 (Curiosity)");
    expect(a.dueAt?.toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });

  it("refuses other grades, unknown books, bad lessons, kinds and dates", () => {
    fails(() => parseAssignmentInput({ bookId: "ncert-fecu1", lesson: 1, kind: "read" }, 7, now));
    fails(() => parseAssignmentInput({ bookId: "my-upload", lesson: 1, kind: "read" }, 6, now));
    fails(() => parseAssignmentInput({ bookId: "ncert-fecu1", lesson: 13, kind: "read" }, 6, now));
    fails(() => parseAssignmentInput({ bookId: "ncert-fecu1", lesson: 0, kind: "read" }, 6, now));
    fails(() => parseAssignmentInput({ bookId: "ncert-fecu1", lesson: 1.5, kind: "read" }, 6, now));
    fails(() => parseAssignmentInput({ bookId: "ncert-fecu1", lesson: 1, kind: "exam" }, 6, now));
    fails(() => parseAssignmentInput({ bookId: "ncert-fecu1", lesson: 1, kind: "read", dueAt: "2035-01-01" }, 6, now));
    fails(() => parseAssignmentInput({ bookId: "ncert-fecu1", lesson: 1, kind: "teach", unitId: "<script>" }, 6, now));
  });

  it("keeps a unit only for teach work", () => {
    expect(parseAssignmentInput({ bookId: "ncert-fegp1", lesson: 1, kind: "teach", unitId: "ex-1.2" }, 6, now).unitId).toBe("ex-1.2");
    expect(parseAssignmentInput({ bookId: "ncert-fegp1", lesson: 1, kind: "read", unitId: "ex-1.2" }, 6, now).unitId).toBeNull();
  });

  it("patches title and due date, and can clear the date", () => {
    expect(parseAssignmentPatch({ dueAt: null }, now)).toEqual({ dueAt: null });
    fails(() => parseAssignmentPatch({ title: "  " }, now));
  });
});

describe("notes", () => {
  it("caps note length at 4000", () => {
    expect(parseNoteInput({ bookId: "ncert-fecu1", lesson: 1, text: " hi " }).text).toBe("hi");
    fails(() => parseNoteInput({ bookId: "ncert-fecu1", lesson: 1, text: "x".repeat(4001) }));
    fails(() => parseNoteInput({ bookId: "ncert-fecu1", lesson: 1, text: "" }));
  });
});

describe("authorisation", () => {
  it("lets only the owning teacher manage a class", () => {
    const cls = { teacher_id: "t1" };
    expect(canManage(cls, { id: "t1", role: "teacher" })).toBe(true);
    expect(canManage(cls, { id: "t2", role: "teacher" })).toBe(false);
    expect(canManage(cls, { id: "t1", role: "student" })).toBe(false);
    expect(canManage(null, { id: "t1", role: "teacher" })).toBe(false);
  });

  it("separates teacher and student actions", () => {
    fails(() => assertTeacher({ role: "student" }), 403);
    fails(() => assertStudent({ role: "teacher" }), 403);
    expect(() => assertTeacher({ role: "teacher" })).not.toThrow();
    fails(() => assertTeacher({ role: "teacher", teacherStatus: "blocked" }), 403);
    fails(() => assertTeacher({ role: "teacher", emailVerified: false }), 403);
    vi.stubEnv("REQUIRE_EMAIL_VERIFICATION", "false");
    expect(() => assertTeacher({ role: "teacher", emailVerified: false })).not.toThrow();
    vi.unstubAllEnvs();
  });

  it("accepts only plain ids", () => {
    expect(validId("3f2a-9b")).toBe(true);
    expect(validId("../x")).toBe(false);
    expect(validId("")).toBe(false);
    expect(validId(5)).toBe(false);
  });
});

describe("join rate limit", () => {
  it("allows 10 tries a minute per user", () => {
    let t = 0;
    const hit = createLimiter(10, 60_000, () => t);
    for (let i = 0; i < 10; i++) expect(hit("u1")).toBe(true);
    expect(hit("u1")).toBe(false);
    expect(hit("u2")).toBe(true);
    t = 60_001;
    expect(hit("u1")).toBe(true);
  });
});

describe("ending a class", () => {
  it("accepts a real end date or null and nothing else", () => {
    expect(parseClassPatch({ endsOn: "2027-03-31" })).toEqual({ endsOn: "2027-03-31" });
    expect(parseClassPatch({ endsOn: null })).toEqual({ endsOn: null });
    expect(parseEndsOn("")).toBeNull();
    for (const bad of ["2027-02-30", "31-03-2027", "2027-3-1", 20270331, "1999-01-01", "2027-03-31'; drop"]) expect(() => parseEndsOn(bad)).toThrow();
  });
  it("a class has ended when archived or after its end date, not on it", () => {
    const today = new Date(2027, 2, 31, 15);
    expect(classEnded({ archived: true, ends_on: null }, today)).toBe(true);
    expect(classEnded({ archived: false, ends_on: null }, today)).toBe(false);
    expect(classEnded({ archived: false, ends_on: "2027-03-31" }, today)).toBe(false);
    expect(classEnded({ archived: false, ends_on: new Date(2027, 2, 30) }, today)).toBe(true);
    expect(dayText(new Date(2027, 0, 5))).toBe("2027-01-05");
  });
});
