import { describe, expect, it } from "vitest";
import { whyAddsSomething } from "./why";

describe("whyAddsSomething", () => {
  it("hides a Why line that only repeats the answer", () => {
    expect(whyAddsSomething("Calcium oxide", "calcium oxide.")).toBe(false);
    expect(whyAddsSomething("H2O", " H2O ")).toBe(false);
    expect(whyAddsSomething("4", "")).toBe(false);
  });
  it("keeps a real explanation", () => {
    expect(whyAddsSomething("Calcium oxide", "Quicklime is calcium oxide; water turns it into slaked lime.")).toBe(true);
    expect(whyAddsSomething(undefined, "Because both sides lose 1.")).toBe(true);
  });
});
