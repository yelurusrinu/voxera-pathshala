import { describe, expect, it } from "vitest";
import { MAX_KEY, MAX_KEYS, MAX_VALUE, parseChanges, validStateKey } from "./state";

describe("validStateKey", () => {
  it("accepts bare voxera keys, including language names", () => {
    expect(validStateKey("voxera:stats")).toBe(true);
    expect(validStateKey("voxera:context:Chinese (Simplified)")).toBe(true);
  });

  it("refuses device-only, prefixed, foreign, control-character and over-long keys", () => {
    for (const k of ["voxera:theme", "voxera:sidebar", "voxera:page-zoom", "voxera:voice-profile", "voxera:voice-focus:x"]) {
      expect(validStateKey(k)).toBe(false);
    }
    expect(validStateKey("voxera:u:abc:stats")).toBe(false);
    expect(validStateKey("voxera:p:abc:stats")).toBe(false);
    expect(validStateKey("other:stats")).toBe(false);
    expect(validStateKey("voxera:")).toBe(false);
    expect(validStateKey("voxera:a\nb")).toBe(false);
    expect(validStateKey(`voxera:${"x".repeat(MAX_KEY)}`)).toBe(false);
    expect(validStateKey(42)).toBe(false);
  });
});

describe("parseChanges", () => {
  it("splits writes and deletes", () => {
    expect(parseChanges({ changes: { "voxera:a": "1", "voxera:b": null } })).toEqual({ writes: [["voxera:a", "1"]], deletes: ["voxera:b"] });
  });

  it("rejects a missing or malformed changes object", () => {
    expect(typeof parseChanges(null)).toBe("string");
    expect(typeof parseChanges({ changes: [] })).toBe("string");
    expect(typeof parseChanges({ set: {} })).toBe("string");
  });

  it("rejects the whole batch when any key or value is bad", () => {
    expect(typeof parseChanges({ changes: { "voxera:a": "1", "voxera:theme": "dark" } })).toBe("string");
    expect(typeof parseChanges({ changes: { "voxera:a": 5 } })).toBe("string");
    expect(typeof parseChanges({ changes: { "voxera:a": "x".repeat(MAX_VALUE + 1) } })).toBe("string");
  });

  it("caps the number of keys in one batch", () => {
    const many = Object.fromEntries(Array.from({ length: MAX_KEYS + 1 }, (_, i) => [`voxera:k${i}`, "v"]));
    expect(parseChanges({ changes: many })).toBe("Too many changes at once.");
  });
});
