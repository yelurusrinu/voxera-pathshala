import { beforeEach, describe, expect, it } from "vitest";
import { activeProfileId, addProfile, listProfiles, removeProfile, scoped, switchProfile } from "./profile";

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
  keys() {
    return [...this.map.keys()];
  }
}

const store = new MemoryStorage();
const local = new Proxy(store, {
  ownKeys: () => store.keys(),
  getOwnPropertyDescriptor: (_t, k) => (store.keys().includes(String(k)) ? { enumerable: true, configurable: true, value: store.getItem(String(k)) } : undefined),
});
(globalThis as { localStorage?: unknown }).localStorage = local;

describe("family profiles", () => {
  beforeEach(() => store.clear());

  it("keeps the existing keys for the default profile so nobody loses progress", () => {
    expect(activeProfileId()).toBe("default");
    expect(scoped("voxera:context:alice")).toBe("voxera:context:alice");
    expect(listProfiles().map((p) => p.name)).toEqual(["Me"]);
  });

  it("gives another person their own keys", () => {
    const ravi = addProfile("Ravi")!;
    switchProfile(ravi.id);
    expect(activeProfileId()).toBe(ravi.id);
    expect(scoped("voxera:context:alice")).toBe(`voxera:p:${ravi.id}:context:alice`);
    expect(scoped("voxera:stats")).toBe(`voxera:p:${ravi.id}:stats`);
    switchProfile("default");
    expect(scoped("voxera:stats")).toBe("voxera:stats");
  });

  it("removing a person deletes only their data and falls back to the default profile", () => {
    const ravi = addProfile("Ravi")!;
    store.setItem("voxera:context:alice", "mine");
    store.setItem(`voxera:p:${ravi.id}:context:alice`, "ravi's");
    switchProfile(ravi.id);
    removeProfile(ravi.id);
    expect(store.getItem(`voxera:p:${ravi.id}:context:alice`)).toBeNull();
    expect(store.getItem("voxera:context:alice")).toBe("mine");
    expect(activeProfileId()).toBe("default");
    expect(listProfiles()).toHaveLength(1);
  });

  it("ignores blank names and never removes the default profile", () => {
    expect(addProfile("   ")).toBeNull();
    removeProfile("default");
    expect(listProfiles()[0].id).toBe("default");
  });
});
