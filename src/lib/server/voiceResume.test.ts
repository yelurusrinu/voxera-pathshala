import { describe, expect, it } from "vitest";
import { RESUME_WINDOW_MS, resumeIsFree } from "./voiceResume";

const now = Date.UTC(2026, 11, 5, 10);
const ago = (ms: number) => new Date(now - ms);

describe("resumeIsFree", () => {
  it("is free for a resume within 30 minutes of the last charged session", () => {
    expect(resumeIsFree(true, ago(10 * 60 * 1000), now)).toBe(true);
    expect(resumeIsFree(true, ago(RESUME_WINDOW_MS - 1), now)).toBe(true);
  });

  it("charges a fresh start even right after a charged session", () => {
    expect(resumeIsFree(false, ago(60 * 1000), now)).toBe(false);
  });

  it("charges a resume after the window or with no charged session", () => {
    expect(resumeIsFree(true, ago(RESUME_WINDOW_MS), now)).toBe(false);
    expect(resumeIsFree(true, null, now)).toBe(false);
    expect(resumeIsFree(true, new Date(now + 60 * 1000), now)).toBe(false);
  });
});
