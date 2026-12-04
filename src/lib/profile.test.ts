import { afterEach, describe, expect, it } from "vitest";
import { activeUserId, scoped, setActiveUser } from "./profile";

afterEach(() => setActiveUser(null));

describe("scoped keys", () => {
  it("leaves keys alone when nobody is signed in", () => {
    expect(activeUserId()).toBeNull();
    expect(scoped("voxera:stats")).toBe("voxera:stats");
  });

  it("puts each signed-in user's data under their own id", () => {
    setActiveUser("user1");
    expect(scoped("voxera:context:alice")).toBe("voxera:u:user1:context:alice");
    expect(scoped("voxera:stats")).toBe("voxera:u:user1:stats");
    setActiveUser("user2");
    expect(scoped("voxera:stats")).toBe("voxera:u:user2:stats");
  });

  it("only rewrites the voxera: prefix", () => {
    setActiveUser("user1");
    expect(scoped("other:voxera:x")).toBe("other:voxera:x");
  });
});
