import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-client", () => ({ signOut: vi.fn(), useSession: vi.fn() }));

import { bareKey, localKey } from "./cloudSync";

describe("sync keys", () => {
  it("maps a user's scoped keys to bare server keys and back", () => {
    expect(bareKey("voxera:u:u1:stats", "u1")).toBe("voxera:stats");
    expect(localKey("voxera:stats", "u1")).toBe("voxera:u:u1:stats");
  });

  it("never syncs another user's keys, unscoped keys or device-only keys", () => {
    expect(bareKey("voxera:u:u2:stats", "u1")).toBeNull();
    expect(bareKey("voxera:stats", "u1")).toBeNull();
    expect(bareKey("voxera:u:u1:voice-profile", "u1")).toBeNull();
    expect(bareKey("voxera:u:u1:theme", "u1")).toBeNull();
  });
});
