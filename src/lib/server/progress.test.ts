import { describe, expect, it } from "vitest";
import { cellFor, deriveProgress, isProgressKey, progressKeys, scrubDoubt, studentState, type AssignmentRef, type StateRow } from "./progress";

const at = new Date("2026-12-01T10:00:00Z");
const row = (userId: string, key: string, value: unknown, updatedAt: Date = at): StateRow => ({ userId, key, value, updatedAt });

const A: AssignmentRef[] = [
  { id: "a-read", bookId: "ncert-fecu1", lesson: 2, kind: "read", unitId: null },
  { id: "a-quiz", bookId: "ncert-fecu1", lesson: 3, kind: "quiz", unitId: null },
  { id: "a-teach", bookId: "ncert-fegp1", lesson: 1, kind: "teach", unitId: "ex-1" },
];

describe("progress keys", () => {
  it("never include personal notes", () => {
    const keys = progressKeys(["ncert-fecu1", "ncert-fegp1", "bad id"]);
    expect(keys).toEqual(["voxera:stats", "voxera:context:ncert-fecu1", "voxera:teach-done:ncert-fecu1", "voxera:context:ncert-fegp1", "voxera:teach-done:ncert-fegp1"]);
    expect(keys.some((k) => k.includes("mynotes"))).toBe(false);
    expect(isProgressKey("voxera:mynotes:ncert-fecu1")).toBe(false);
    expect(isProgressKey("voxera:context:ncert-fecu1")).toBe(true);
  });

  it("ignore mynotes rows even if they are passed in", () => {
    const s = studentState([row("s1", "voxera:mynotes:ncert-fecu1", { secret: "my diary" }, new Date("2030-01-01"))]);
    expect(s.lastActive).toBeNull();
    expect(s.books.size).toBe(0);
    const p = deriveProgress(A, [{ id: "s1", name: "Asha", grade: 6 }], [row("s1", "voxera:mynotes:ncert-fecu1", { doubts: [{ text: "secret", chapter: 1, at: 1 }] })]);
    expect(JSON.stringify(p)).not.toContain("secret");
  });
});

describe("cells", () => {
  const state = studentState([
    row("s1", "voxera:stats", { finished: { "ncert-fecu1": 2 }, days: {} }),
    row("s1", "voxera:context:ncert-fecu1", {
      tests: [{ at: 1, score: 1, total: 4, lessons: [{ chapter: 2, score: 1, total: 4 }] }],
      drill: { kind: "quiz", run: 5, items: [{ chapter: 2 }, { chapter: 2 }, { chapter: 2 }], results: ["understood", "revise", "understood"] },
    }),
    row("s1", "voxera:teach-done:ncert-fegp1", { "1": ["ex-1", "ex-2"] }),
  ]);

  it("marks reading done from finished chapters", () => {
    expect(cellFor(state, A[0]).done).toBe(true);
    expect(cellFor(state, { ...A[0], lesson: 3 }).done).toBe(false);
  });

  it("scores quizzes from the latest attempt", () => {
    expect(cellFor(state, A[1])).toEqual({ done: true, score: 67 });
  });

  it("checks the worked example on the teaching board", () => {
    expect(cellFor(state, A[2]).done).toBe(true);
    expect(cellFor(state, { ...A[2], unitId: "ex-9" }).done).toBe(false);
    expect(cellFor(state, { ...A[2], unitId: null }).done).toBe(true);
  });

  it("maps chapter indexes to NCERT chapter numbers when only some chapters are downloaded", () => {
    const partial = studentState(
      [
        row("s1", "voxera:stats", { finished: { "ncert-fecu1": 1 } }),
        row("s1", "voxera:context:ncert-fecu1", { tests: [{ at: 1, lessons: [{ chapter: 1, score: 2, total: 2 }] }] }),
      ],
      { "ncert-fecu1": [4, 7] },
    );
    expect(cellFor(partial, { ...A[0], lesson: 4 }).done).toBe(true);
    expect(cellFor(partial, { ...A[0], lesson: 7 }).done).toBe(false);
    expect(cellFor(partial, { ...A[1], lesson: 7 })).toEqual({ done: true, score: 100 });
  });

  it("survives junk values", () => {
    const junk = studentState([row("s1", "voxera:stats", "nope"), row("s1", "voxera:context:ncert-fecu1", null), row("s1", "voxera:teach-done:ncert-fegp1", [1])]);
    expect(A.map((a) => cellFor(junk, a).done)).toEqual([false, false, false]);
  });
});

describe("class roll-up", () => {
  const members = [
    { id: "s1", name: "Asha", grade: 6 },
    { id: "s2", name: "Ravi", grade: 6 },
    { id: "s3", name: "Meera", grade: 6 },
  ];
  const ctx = (score: number, doubts: { text: string; chapter: number; at: number }[]) => ({
    tests: [{ at: 1, score, total: 4, lessons: [{ chapter: 2, score, total: 4 }] }],
    doubts,
  });
  const rows = [
    row("s1", "voxera:context:ncert-fecu1", ctx(1, [{ text: "Why is the sky blue?", chapter: 2, at: 3 }]), new Date("2026-12-02T00:00:00Z")),
    row("s2", "voxera:context:ncert-fecu1", ctx(2, [{ text: "why is the sky  blue?", chapter: 2, at: 4 }, { text: "Call me on 98765 43210", chapter: 1, at: 5 }])),
    row("s3", "voxera:context:ncert-other", ctx(0, [{ text: "Not this class", chapter: 0, at: 9 }])),
  ];
  const p = deriveProgress(A, members, rows);

  it("gives last active per student without names in doubts", () => {
    expect(p.students.map((s) => s.lastActive)).toEqual(["2026-12-02T00:00:00.000Z", at.toISOString(), at.toISOString()]);
    expect(p.doubts[0]).toEqual({ text: "Why is the sky blue?", bookId: "ncert-fecu1", lesson: 3, students: 2 });
    expect(JSON.stringify(p.doubts)).not.toMatch(/Asha|Ravi|s1|s2|98765/);
    expect(p.doubts.some((d) => d.text.includes("Not this class"))).toBe(false);
  });

  it("finds weak topics among assigned lessons", () => {
    expect(p.weakTopics).toEqual([{ bookId: "ncert-fecu1", lesson: 3, average: 38, students: 2 }]);
  });

  it("scrubs contact details from doubt text", () => {
    expect(scrubDoubt("mail a@b.co or +91 98765-43210 now")).toBe("mail [email] or [number] now");
  });
});
