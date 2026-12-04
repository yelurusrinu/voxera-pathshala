import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  plugins: [
    inferAdditionalFields({
      user: {
        grade: { type: "number", required: false },
        medium: { type: "string", required: false },
      },
    }),
  ],
});

export const { useSession, signIn, signUp, signOut, requestPasswordReset, resetPassword } = authClient;

let providers: Promise<{ google: boolean }> | null = null;

export async function googleEnabled(): Promise<boolean> {
  providers ??= fetch("/api/auth/providers")
    .then((r) => (r.ok ? (r.json() as Promise<{ google: boolean }>) : { google: false }))
    .catch(() => {
      providers = null;
      return { google: false };
    });
  return (await providers).google === true;
}

const ORIGIN = "http://pathshala.invalid";

export function safeNext(next: string | null | undefined, fallback = "/library"): string {
  if (!next || !next.startsWith("/")) return fallback;
  try {
    const url = new URL(next, ORIGIN);
    const path = url.pathname + url.search + url.hash;
    return url.origin === ORIGIN && !/^\/[/\\]/.test(path) ? path : fallback;
  } catch {
    return fallback;
  }
}
