import { describe, expect, it } from "vitest";
import { dayKey, minutesSince, streak, type Stats } from "./stats";

const DAY = 86400000;
const now = new Date(2026, 10, 23, 20).getTime();

describe("listening stats", () => {
  it("counts consecutive days with at least a minute of listening", () => {
    const stats: Stats = {
      days: { [dayKey(now)]: 300, [dayKey(now - DAY)]: 120, [dayKey(now - 2 * DAY)]: 30, [dayKey(now - 3 * DAY)]: 600 },
      finished: {},
    };
    expect(streak(stats, now)).toBe(2);
  });

  it("keeps yesterday's streak alive before today's listening", () => {
    const stats: Stats = { days: { [dayKey(now - DAY)]: 120, [dayKey(now - 2 * DAY)]: 90 }, finished: {} };
    expect(streak(stats, now)).toBe(2);
  });

  it("sums minutes over the last days", () => {
    const stats: Stats = { days: { [dayKey(now)]: 600, [dayKey(now - 6 * DAY)]: 300, [dayKey(now - 7 * DAY)]: 900 }, finished: {} };
    expect(minutesSince(stats, 7, now)).toBe(15);
  });
});
