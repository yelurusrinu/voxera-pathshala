import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";
const EARLY_MS = 5 * 60 * 1000;

type Credentials =
  | { type: "service_account"; client_email: string; private_key: string }
  | { type: "authorized_user"; client_id: string; client_secret: string; refresh_token: string };

let cached: { token: string; until: number } | null = null;

export const vertexProject = () => process.env.VERTEX_PROJECT?.trim() || undefined;

export function vertexUrl(model: string): string {
  const location = process.env.VERTEX_LOCATION?.trim() || "asia-south1";
  const host = location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`;
  return `https://${host}/v1/projects/${vertexProject()}/locations/${location}/publishers/google/models/${model}:generateContent`;
}

const b64url = (s: string) => Buffer.from(s).toString("base64url");

export function tokenRequest(creds: Credentials, nowSeconds: number): URLSearchParams {
  if (creds.type === "authorized_user") {
    return new URLSearchParams({ grant_type: "refresh_token", client_id: creds.client_id, client_secret: creds.client_secret, refresh_token: creds.refresh_token });
  }
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: creds.client_email, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600 }));
  const signature = createSign("RSA-SHA256").update(`${head}.${claims}`).sign(creds.private_key).toString("base64url");
  return new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claims}.${signature}` });
}

export async function vertexToken(): Promise<string> {
  if (cached && Date.now() < cached.until) return cached.token;
  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (!file) throw new Error("GOOGLE_APPLICATION_CREDENTIALS is not set.");
  const creds = JSON.parse(await readFile(file, "utf8")) as Credentials;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenRequest(creds, Math.floor(Date.now() / 1000)),
  });
  const data = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error_description?: string } | null;
  if (!res.ok || !data?.access_token) throw new Error(data?.error_description || `Google sign-in returned ${res.status}.`);
  cached = { token: data.access_token, until: Date.now() + (data.expires_in ?? 3600) * 1000 - EARLY_MS };
  return cached.token;
}
