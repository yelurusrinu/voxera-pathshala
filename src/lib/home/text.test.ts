import { describe, expect, it } from "vitest";
import { tidyQuote } from "./text";

describe("tidyQuote", () => {
  it("strips outer quotes and curls inner ones", () => {
    expect(tidyQuote('"What is "rust" in Fe3O4?"')).toBe("What is “rust” in Fe3O4?");
    expect(tidyQuote("don't")).toBe("don’t");
  });
});
