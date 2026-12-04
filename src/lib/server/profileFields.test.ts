import { describe, expect, it } from "vitest";
import { cleanGrade, parseProfilePatch, sanitizeUserWrite } from "./profileFields";

describe("cleanGrade", () => {
  it("keeps whole classes 6 to 12 and drops anything else", () => {
    expect(cleanGrade(6)).toBe(6);
    expect(cleanGrade("12")).toBe(12);
    for (const bad of [5, 13, 7.5, "", "ten", null, undefined]) expect(cleanGrade(bad)).toBeNull();
  });
});

describe("parseProfilePatch", () => {
  it("accepts valid name, class and medium, and null to clear the class", () => {
    expect(parseProfilePatch({ name: "  Ravi ", grade: 8, medium: "Hindi" })).toEqual({ name: "Ravi", grade: 8, medium: "Hindi" });
    expect(parseProfilePatch({ grade: null })).toEqual({ grade: null });
  });

  it("explains what is wrong", () => {
    expect(parseProfilePatch({ grade: 3 })).toMatch(/6 to 12/);
    expect(parseProfilePatch({ medium: "Telugu" })).toMatch(/English or Hindi/);
    expect(parseProfilePatch({ name: "   " })).toMatch(/empty/);
    expect(parseProfilePatch({})).toBe("Nothing to change.");
    expect(parseProfilePatch([])).toMatch(/JSON object/);
  });
});

describe("sanitizeUserWrite", () => {
  it("forces stored fields into range, even from direct Better Auth calls", () => {
    expect(sanitizeUserWrite({ grade: 99, medium: "French", name: "x".repeat(100), image: "javascript:alert(1)" })).toEqual({
      grade: null,
      medium: "English",
      name: "x".repeat(60),
      image: null,
    });
    expect(sanitizeUserWrite({ email: "a@example.test" })).toEqual({ email: "a@example.test" });
  });
});

describe("role", () => {
  it("defaults to student and accepts only student or teacher", async () => {
    const { cleanRole, parseProfilePatch, sanitizeUserWrite } = await import("./profileFields");
    expect(cleanRole("teacher")).toBe("teacher");
    expect(cleanRole("admin")).toBe("student");
    expect(sanitizeUserWrite({ role: "admin" }).role).toBe("student");
    expect(parseProfilePatch({ role: "teacher" })).toEqual({ role: "teacher" });
    expect(typeof parseProfilePatch({ role: "admin" })).toBe("string");
  });
});
