import { describe, expect, it } from "vitest";
import { HttpError } from "./httpError";
import { isUuid, legacyNotes, mergeNotePatch, parseNoteInput } from "./notesRules";

const fails = (fn: () => unknown) => expect(fn).toThrow(HttpError);
const id = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

describe("personal notes input", () => {
  it("keeps a valid client uuid and drops anything else", () => {
    expect(parseNoteInput({ id, bookId: "ncert-jesc1", lesson: 2, text: "Ohm's law" })).toEqual({ id, bookId: "ncert-jesc1", lesson: 2, page: null, quote: null, text: "Ohm's law", type: "note" });
    expect(parseNoteInput({ id: "n-1", bookId: "ncert-jesc1", lesson: 0, text: "x" }).id).toBeNull();
    expect(isUuid("'; drop table notes")).toBe(false);
  });
  it("refuses empty, oversized and badly typed notes", () => {
    fails(() => parseNoteInput({ bookId: "ncert-jesc1", lesson: 1, text: "  " }));
    fails(() => parseNoteInput({ bookId: "../x", lesson: 1, text: "a" }));
    fails(() => parseNoteInput({ bookId: "ncert-jesc1", lesson: -1, text: "a" }));
    fails(() => parseNoteInput({ bookId: "ncert-jesc1", lesson: 1, text: "a".repeat(4001) }));
    fails(() => parseNoteInput({ bookId: "ncert-jesc1", lesson: 1, text: "a", type: "secret" }));
    fails(() => parseNoteInput({ bookId: "ncert-jesc1", lesson: 1, text: "a", page: 1.5 }));
    expect(parseNoteInput({ bookId: "ncert-jesc1", lesson: 1, text: "", quote: "V = IR" }).quote).toBe("V = IR");
  });
  it("a patch changes only the fields sent and cannot empty the note", () => {
    const cur = { lesson: 1, page: 4, quote: null, text: "old", type: "note" as const };
    expect(mergeNotePatch({ text: "new", bookId: "other-book" }, cur)).toEqual({ ...cur, text: "new" });
    expect(mergeNotePatch({ page: null }, cur).page).toBeNull();
    fails(() => mergeNotePatch({ text: "" }, cur));
  });
});

describe("moving old voxera:mynotes rows", () => {
  it("reads the old array, cleans each note and skips broken ones", () => {
    const value = JSON.stringify([
      { id: "a", bookId: "ignored", lesson: 1, text: "Keep me", type: "formula", createdAt: 1_700_000_000_000, updatedAt: 1_700_000_100_000, page: 3 },
      { id: "b", lesson: "x", text: "bad lesson" },
      { id: "c", lesson: 2, text: "" },
      { id: "d", lesson: 2, text: "Future", createdAt: 9e15, type: "weird" },
    ]);
    const out = legacyNotes("voxera:mynotes:ncert-jesc1", value, 1_800_000_000_000);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ bookId: "ncert-jesc1", lesson: 1, page: 3, type: "formula", text: "Keep me" });
    expect(out[0].createdAt.getTime()).toBe(1_700_000_000_000);
    expect(out[1]).toMatchObject({ type: "note" });
    expect(out[1].createdAt.getTime()).toBe(1_800_000_000_000);
  });
  it("ignores other keys and bad JSON", () => {
    expect(legacyNotes("voxera:stats", "[]")).toEqual([]);
    expect(legacyNotes("voxera:mynotes:ncert-jesc1", "{oops")).toEqual([]);
    expect(legacyNotes("voxera:mynotes:../x", "[]")).toEqual([]);
  });
});
