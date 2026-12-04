import { describe, expect, it } from "vitest";
import { emailDomain, teacherEmailProblem } from "./emailPolicy";

describe("teacher email policy", () => {
  it("refuses free providers, including country and sub domains", () => {
    for (const email of ["a@gmail.com", "a@GoogleMail.com", "a@yahoo.co.in", "a@outlook.in", "a@hotmail.co.uk", "a@icloud.com", "a@me.com", "a@proton.me", "a@protonmail.com", "a@mail.com", "a@rediffmail.com", "a@zoho.in", "a@gmx.de", "a@yandex.ru", "a@aol.com", "a@live.com", "a@msn.com", "a@ymail.com"]) {
      expect(teacherEmailProblem(email, {}), email).not.toBeNull();
    }
  });

  it("accepts organization emails, including .me and .live TLDs", () => {
    for (const email of ["t@dps.edu.in", "teacher1@example.test", "t@school.me", "t@kv.live", "t@mail.school.org"]) expect(teacherEmailProblem(email, {}), email).toBeNull();
  });

  it("refuses broken emails and the username domain", () => {
    expect(teacherEmailProblem("nope", {})).not.toBeNull();
    expect(teacherEmailProblem("a@", {})).not.toBeNull();
    expect(teacherEmailProblem("kid@users.pathshala.invalid", {})).not.toBeNull();
    expect(emailDomain("A@Ex.Test")).toBe("ex.test");
  });

  it("adds names and domains from TEACHER_EMAIL_BLOCKLIST", () => {
    const env = { TEACHER_EMAIL_BLOCKLIST: "fastmail, @tutanota.com" };
    expect(teacherEmailProblem("a@fastmail.fm", env)).not.toBeNull();
    expect(teacherEmailProblem("a@tutanota.com", env)).not.toBeNull();
    expect(teacherEmailProblem("a@dps.edu.in", env)).toBeNull();
  });

  it("only allows listed domains when TEACHER_EMAIL_DOMAINS is set", () => {
    const env = { TEACHER_EMAIL_DOMAINS: "kvs.gov.in,dps.edu" };
    expect(teacherEmailProblem("a@kvs.gov.in", env)).toBeNull();
    expect(teacherEmailProblem("a@delhi.kvs.gov.in", env)).toBeNull();
    expect(teacherEmailProblem("a@notkvs.gov.in", env)).not.toBeNull();
    expect(teacherEmailProblem("a@other.edu", env)).not.toBeNull();
  });
});
