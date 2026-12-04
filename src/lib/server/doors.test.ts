import { describe, expect, it } from "vitest";
import { newUserRow, readDoor, sessionRefusal } from "./doors";

describe("wrong door", () => {
  it("refuses a teacher at the student door and a student at the teacher door", () => {
    expect(sessionRefusal({ role: "teacher", teacher_status: "active" }, "student", false)?.code).toBe("WRONG_DOOR_TEACHER");
    expect(sessionRefusal({ role: "student" }, "teacher", false)?.code).toBe("WRONG_DOOR_STUDENT");
  });

  it("lets each role in at its own door, and with no door header", () => {
    expect(sessionRefusal({ role: "teacher", teacher_status: "active" }, "teacher", false)).toBeNull();
    expect(sessionRefusal({ role: "student" }, "student", false)).toBeNull();
    expect(sessionRefusal({ role: "student" }, null, true)).toBeNull();
    expect(sessionRefusal({ role: "teacher" }, null, false)).toBeNull();
  });

  it("refuses blocked teachers everywhere and teachers through Google", () => {
    expect(sessionRefusal({ role: "teacher", teacher_status: "blocked" }, "teacher", false)?.code).toBe("BLOCKED");
    expect(sessionRefusal({ role: "teacher" }, null, true)?.code).toBe("TEACHER_GOOGLE");
  });

  it("reads only known doors", () => {
    expect(readDoor("teacher")).toBe("teacher");
    expect(readDoor("admin")).toBeNull();
    expect(readDoor(null)).toBeNull();
  });
});

describe("new user rows", () => {
  it("marks username students confirmed and refuses usernames anywhere else", () => {
    const row = newUserRow({ email: "asha@users.pathshala.invalid", username: "Asha", role: "student" }, { social: false }) as Record<string, unknown>;
    expect(row).toMatchObject({ username: "asha", emailVerified: true, role: "student", teacher_status: null });
    expect(typeof newUserRow({ email: "x@users.pathshala.invalid", role: "student" }, { social: false })).toBe("string");
    expect(typeof newUserRow({ email: "asha@gmail.com", username: "asha" }, { social: false })).toBe("string");
    expect(typeof newUserRow({ email: "bob@users.pathshala.invalid", username: "asha" }, { social: false })).toBe("string");
    expect(typeof newUserRow({ email: "asha@users.pathshala.invalid", username: "asha", role: "teacher" }, { social: false })).toBe("string");
  });

  it("checks teacher email and school, and makes them active", () => {
    expect(typeof newUserRow({ email: "t@gmail.com", role: "teacher", school: "DPS" }, { social: false, env: {} })).toBe("string");
    expect(typeof newUserRow({ email: "t@dps.edu.in", role: "teacher", school: "  " }, { social: false, env: {} })).toBe("string");
    const row = newUserRow({ email: "t@dps.edu.in", role: "teacher", school: " Delhi  Public School ", subjects: "Maths", grade: 8 }, { social: false, env: {} });
    expect(row).toMatchObject({ role: "teacher", school: "Delhi Public School", subjects: "Maths", teacher_status: "active", grade: null });
  });

  it("makes Google sign-ups students and clears teacher fields for students", () => {
    expect(newUserRow({ email: "a@gmail.com", role: "teacher", school: "X" }, { social: true })).toMatchObject({ role: "student", school: null, teacher_status: null });
    expect(newUserRow({ email: "a@gmail.com", school: "X", teacher_status: "active" }, { social: false })).toMatchObject({ role: "student", school: null, teacher_status: null });
  });
});
