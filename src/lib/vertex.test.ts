import { createVerify, generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generate } from "./gemini";
import { tokenRequest, vertexUrl } from "./vertex";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("vertex sign-in", () => {
  it("signs a service-account JWT that the public key verifies", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const body = tokenRequest(
      { type: "service_account", client_email: "sa@p.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() },
      1000,
    );
    expect(body.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    const [head, claims, signature] = body.get("assertion")!.split(".");
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ iss: "sa@p.iam.gserviceaccount.com", iat: 1000, exp: 4600 });
    expect(createVerify("RSA-SHA256").update(`${head}.${claims}`).verify(publicKey, Buffer.from(signature, "base64url"))).toBe(true);
  });

  it("refreshes a signed-in user's token", () => {
    const body = tokenRequest({ type: "authorized_user", client_id: "c", client_secret: "s", refresh_token: "r" }, 0);
    expect(Object.fromEntries(body)).toEqual({ grant_type: "refresh_token", client_id: "c", client_secret: "s", refresh_token: "r" });
  });
});

describe("text calls", () => {
  it("defaults to the Mumbai region", () => {
    vi.stubEnv("VERTEX_PROJECT", "demo");
    vi.stubEnv("VERTEX_LOCATION", "");
    expect(vertexUrl("gemini-3.5-flash")).toBe(
      "https://asia-south1-aiplatform.googleapis.com/v1/projects/demo/locations/asia-south1/publishers/google/models/gemini-3.5-flash:generateContent",
    );
  });

  it("uses the API key when Vertex is not set up", async () => {
    vi.stubEnv("VERTEX_PROJECT", "");
    vi.stubEnv("GEMINI_API_KEY", "k");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ candidates: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await generate("gemini-3.5-flash", {}, 0);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("generativelanguage.googleapis.com");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("k");
  });
});
