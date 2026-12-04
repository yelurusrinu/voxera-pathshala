import { describe, expect, it } from "vitest";
import { parseNoteCommand } from "@/lib/notes/voice";

describe("parseNoteCommand", () => {
  it("takes the words after note this", () => {
    expect(parseNoteCommand("Note this the discriminant decides the roots")).toEqual({ text: "the discriminant decides the roots" });
    expect(parseNoteCommand("note that, speed is distance over time.")).toEqual({ text: "speed is distance over time" });
  });
  it("handles note down and write this down", () => {
    expect(parseNoteCommand("note down photosynthesis needs light")).toEqual({ text: "photosynthesis needs light" });
    expect(parseNoteCommand("write this down: area is pi r squared")).toEqual({ text: "area is pi r squared" });
  });
  it("handles write a note", () => {
    expect(parseNoteCommand("Write a note that this comes in the exam")).toEqual({ text: "this comes in the exam" });
    expect(parseNoteCommand("hey, can you make a quick note about the formula for work")).toEqual({ text: "the formula for work" });
  });
  it("allows an empty text so the passage alone is saved", () => {
    expect(parseNoteCommand("note this")).toEqual({ text: "" });
    expect(parseNoteCommand("write a note")).toEqual({ text: "" });
  });
  it("reads the type from the end", () => {
    expect(parseNoteCommand("note this down as important")).toEqual({ text: "", type: "important" });
    expect(parseNoteCommand("note this kinetic energy formula as exam point")).toEqual({ text: "kinetic energy formula", type: "exam" });
  });
  it("handles Hindi before or after", () => {
    expect(parseNoteCommand("नोट करो कि आयत का क्षेत्रफल लंबाई गुणा चौड़ाई है")).toEqual({ text: "कि आयत का क्षेत्रफल लंबाई गुणा चौड़ाई है" });
    expect(parseNoteCommand("ये फॉर्मूला नोट करो")).toEqual({ text: "ये फॉर्मूला" });
    expect(parseNoteCommand("इसे नोट करो")).toEqual({ text: "" });
  });
  it("ignores ordinary speech", () => {
    expect(parseNoteCommand("explain this note to me")).toBeNull();
    expect(parseNoteCommand("what is a footnote")).toBeNull();
    expect(parseNoteCommand("noted, go on")).toBeNull();
    expect(parseNoteCommand("")).toBeNull();
  });
});
