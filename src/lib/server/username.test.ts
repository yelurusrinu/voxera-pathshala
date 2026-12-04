import { describe, expect, it } from "vitest";
import { cleanUsername, isUsernameEmail, usernameEmail } from "./username";

describe("usernames", () => {
  it("accepts 3 to 20 lowercase letters, numbers and _", () => {
    expect(cleanUsername("  Asha_09 ")).toBe("asha_09");
    expect(cleanUsername("abc")).toBe("abc");
    expect(cleanUsername("a".repeat(20))).toBe("a".repeat(20));
  });

  it("refuses short, long, odd characters and reserved names", () => {
    for (const bad of ["ab", "a".repeat(21), "asha.k", "asha k", "आशा", "admin", "Teacher", "", null, 42]) expect(cleanUsername(bad)).toBeNull();
  });

  it("maps to a reserved email that is never a real inbox", () => {
    expect(usernameEmail("asha")).toBe("asha@users.pathshala.invalid");
    expect(isUsernameEmail("ASHA@users.pathshala.invalid")).toBe(true);
    expect(isUsernameEmail("asha@gmail.com")).toBe(false);
  });
});
