import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock("./db", () => ({ query }));
vi.mock("./session", () => {
  class HttpError extends Error {
    constructor(
      readonly status: number,
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    HttpError,
    errorResponse: (err: unknown) =>
      err instanceof HttpError ? Response.json({ code: err.code, error: err.message }, { status: err.status }) : Response.json({}, { status: 500 }),
  };
});

import { HttpError } from "./session";
import { consume, dailyLimit, spend, usageToday } from "./usage";

beforeEach(() => query.mockReset());
afterEach(() => vi.unstubAllEnvs());

describe("dailyLimit", () => {
  it("uses the documented defaults", () => {
    expect(dailyLimit("voice")).toBe(60);
    expect(dailyLimit("teach")).toBe(200);
    expect(dailyLimit("insight")).toBe(100);
    expect(dailyLimit("upload")).toBe(10);
    expect(dailyLimit("import")).toBe(20);
    expect(dailyLimit("tool")).toBe(1500);
  });

  it("reads LIMIT_<KIND>_PER_DAY, including zero to turn a feature off", () => {
    vi.stubEnv("LIMIT_TEACH_PER_DAY", "5");
    vi.stubEnv("LIMIT_UPLOAD_PER_DAY", "0");
    expect(dailyLimit("teach")).toBe(5);
    expect(dailyLimit("upload")).toBe(0);
  });

  it("falls back to the default for negative or non-numeric values", () => {
    vi.stubEnv("LIMIT_VOICE_PER_DAY", "-1");
    vi.stubEnv("LIMIT_INSIGHT_PER_DAY", "lots");
    expect(dailyLimit("voice")).toBe(60);
    expect(dailyLimit("insight")).toBe(100);
  });

  it("treats empty, blank and fractional values as unset", () => {
    vi.stubEnv("LIMIT_TEACH_PER_DAY", "");
    vi.stubEnv("LIMIT_UPLOAD_PER_DAY", "   ");
    vi.stubEnv("LIMIT_IMPORT_PER_DAY", "2.5");
    expect(dailyLimit("teach")).toBe(200);
    expect(dailyLimit("upload")).toBe(10);
    expect(dailyLimit("import")).toBe(20);
  });
});

describe("consume", () => {
  it("passes user, kind, amount and the limit to one atomic upsert", async () => {
    vi.stubEnv("LIMIT_IMPORT_PER_DAY", "3");
    query.mockResolvedValueOnce([{ count: 2 }]);
    await expect(consume("u1", "import", 2)).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual(["u1", "import", 2, 3]);
  });

  it("defaults the amount to one", async () => {
    query.mockResolvedValueOnce([{ count: 1 }]);
    await consume("u1", "voice");
    expect(query.mock.calls[0][1]).toEqual(["u1", "voice", 1, 60]);
  });

  it("answers 429 with code limit when the upsert writes nothing", async () => {
    query.mockResolvedValueOnce([]);
    const err = await consume("u1", "teach").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 429, code: "limit" });
    expect((err as Error).message).toBe("You've used today's teaching board lessons (200 a day). It resets at midnight UTC.");
  });

  it("spend turns an exhausted limit into a 429 response with code limit", async () => {
    query.mockResolvedValueOnce([]);
    const res = await spend("u1", "voice");
    expect(res?.status).toBe(429);
    expect(await res?.json()).toMatchObject({ code: "limit" });
  });

  it("spend returns null when the allowance is available", async () => {
    query.mockResolvedValueOnce([{ count: 1 }]);
    expect(await spend("u1", "tool")).toBeNull();
  });
});

describe("usageToday", () => {
  it("reports every kind, with zero for kinds not used today", async () => {
    vi.stubEnv("LIMIT_VOICE_PER_DAY", "7");
    query.mockResolvedValueOnce([
      { kind: "voice", count: 4 },
      { kind: "upload", count: 10 },
    ]);
    const usage = await usageToday("u1");
    expect(query.mock.calls[0][1]).toEqual(["u1"]);
    expect(usage).toEqual({
      voice: { used: 4, limit: 7 },
      teach: { used: 0, limit: 200 },
      insight: { used: 0, limit: 100 },
      upload: { used: 10, limit: 10 },
      import: { used: 0, limit: 20 },
      tool: { used: 0, limit: 1500 },
    });
  });
});
