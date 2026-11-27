import { describe, expect, it } from "vitest";
import type { CatalogItem } from "@/lib/book/types";
import { recordCheck, initialContext, addDoubt } from "@/lib/context/manager";
import { buildDashboard, reportText } from "./dashboard";

const item = (id: string, kind: "textbook" | "story" = "textbook"): CatalogItem => ({ id, title: id.toUpperCase(), author: "", blurb: "", language: "English", color: "", chapters: 5, passages: 10, kind, subject: "Physics" });

describe("study dashboard", () => {
  it("summarises started textbooks and leaves out stories and untouched units", () => {
    const light = { ...addDoubt(recordCheck(recordCheck(initialContext(), "Shadows", "revise", 0, 2), "Mirrors", "understood", 0, 3), "why is it dark?", 1, 5), furthestRead: 4, learner: "Class 7", tests: [{ at: 1, score: 7, total: 10, lessons: [] }] };
    const ctx: Record<string, object> = { light, story: { ...initialContext(), furthestRead: 3 }, fresh: initialContext() };
    const d = buildDashboard([item("light"), item("story", "story"), item("fresh")], (id) => ctx[id] ?? null, 1000);
    expect(d.learner).toBe("Class 7");
    expect(d.units).toEqual([{ id: "light", title: "LIGHT", subject: "Physics", percent: 50, answered: 2, understood: 1, due: 1, doubts: 1, lastTest: { at: 1, score: 7, total: 10, lessons: [] } }]);
    expect(d.due.map((x) => x.idea)).toEqual(["Shadows"]);
    const text = reportText(d, "Ravi", 3, 40);
    expect(text).toContain("Voxera Pathshala progress: Ravi (Class 7)");
    expect(text).toContain("• LIGHT: 50% read, 1/2 right, last whole-book test 7/10");
    expect(text).toContain("To revise: Shadows");
    expect(text).toContain('Recent doubts: "why is it dark?"');
  });
});
