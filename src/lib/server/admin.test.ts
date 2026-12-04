import { describe, expect, it } from "vitest";
import { isAdmin } from "./admin";

const env = { ADMIN_EMAILS: " Boss@School.test , ops@school.test" };

describe("admin check", () => {
  it("needs a listed email that is confirmed", () => {
    expect(isAdmin({ email: "boss@school.test", emailVerified: true }, env)).toBe(true);
    expect(isAdmin({ email: "OPS@school.test", emailVerified: true }, env)).toBe(true);
    expect(isAdmin({ email: "boss@school.test", emailVerified: false }, env)).toBe(false);
    expect(isAdmin({ email: "kid@school.test", emailVerified: true }, env)).toBe(false);
  });

  it("is nobody when ADMIN_EMAILS is empty or the user is missing", () => {
    expect(isAdmin({ email: "boss@school.test", emailVerified: true }, {})).toBe(false);
    expect(isAdmin(null, env)).toBe(false);
    expect(isAdmin({ email: "", emailVerified: true }, { ADMIN_EMAILS: "," })).toBe(false);
  });
});
