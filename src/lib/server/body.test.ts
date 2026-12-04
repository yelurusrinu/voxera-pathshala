import { describe, expect, it } from "vitest";
import { readCapped, readJson } from "./body";

function chunked(chunks: string[], headers: Record<string, string> = {}) {
  let pulled = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled < chunks.length) controller.enqueue(new TextEncoder().encode(chunks[pulled++]));
      else controller.close();
    },
  });
  const request = new Request("http://localhost/x", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  return { request, pulled: () => pulled };
}

describe("readCapped", () => {
  it("reads a body under the cap", async () => {
    const { request } = chunked(["ab", "cd"]);
    expect(new TextDecoder().decode((await readCapped(request, 10))!)).toBe("abcd");
  });

  it("stops reading a chunked body with no content-length once it passes the cap", async () => {
    const { request, pulled } = chunked(["12345", "67890", "abcde", "fghij"]);
    expect(await readCapped(request, 8)).toBeNull();
    expect(pulled()).toBeLessThan(4);
  });

  it("refuses up front when content-length is over the cap", async () => {
    const request = new Request("http://localhost/x", { method: "POST", body: "x".repeat(20) });
    expect(await readCapped(request, 8)).toBeNull();
  });
});

describe("readJson", () => {
  it("parses JSON, gives null for bad JSON and 413 for too much", async () => {
    expect(await readJson(chunked(['{"a":', "1}"]).request, 100)).toEqual({ a: 1 });
    expect(await readJson(chunked(["{nope"]).request, 100)).toBeNull();
    const res = await readJson(chunked(["x".repeat(50), "x".repeat(60)]).request, 100);
    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(413);
  });
});
