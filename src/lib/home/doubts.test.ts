import { describe, expect, it } from "vitest";
import { groupDoubts } from "./doubts";

const d = (id: string, question: string, createdAt: string, answer: string | null = null) => ({ id, bookId: "b", chapter: 1, source: "lesson" as const, question, answer, createdAt });

describe("groupDoubts", () => {
  it("groups repeats and keeps the newest with a count", () => {
    const out = groupDoubts([d("1", "What is rust?", "2026-01-01", "Oxide"), d("2", "what is rust", "2026-01-02")]);
    expect(out).toHaveLength(1);
    expect(out[0].count).toBe(2);
    expect(out[0].doubt.id).toBe("2");
    expect(out[0].doubt.answer).toBe("Oxide");
  });
});
