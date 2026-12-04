import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { pool } from "./db";
import { actionEmail, sendMail } from "./email";
import { sanitizeUserWrite } from "./profileFields";

const google =
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, prompt: "select_account" as const } }
    : undefined;

export const googleEnabled = Boolean(google);

// Not awaited: a slow or failing send must not reveal whether an email has an account.
function deliver(mail: Parameters<typeof sendMail>[0]) {
  void sendMail(mail).catch((err) => console.error("auth email failed", err instanceof Error ? err.message : err));
}

// Schema-affecting options (user.additionalFields, rateLimit.storage, plugins with tables) must match scripts/migrate.mjs.
export const auth = betterAuth({
  appName: "Voxera Pathshala",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: pool,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    sendResetPassword: async ({ user, url }) => {
      const mail = actionEmail({
        name: user.name || "there",
        intro: "Someone asked to reset the password for your Voxera Pathshala account. Use the button below to choose a new one.",
        button: "Choose a new password",
        url,
        outro: "The link works for one hour. If you did not ask for this, you can ignore this email.",
      });
      deliver({ to: user.email, subject: "Reset your Voxera Pathshala password", ...mail });
    },
  },
  socialProviders: google,
  // No trustedProviders: with email verification off, trusting Google would let someone who pre-registered a victim's email keep access after the victim links Google.
  account: { accountLinking: { enabled: true } },
  user: {
    additionalFields: {
      grade: { type: "number", required: false, input: true },
      medium: { type: "string", required: false, defaultValue: "English", input: true },
    },
  },
  databaseHooks: {
    user: {
      create: { before: async (user) => ({ data: sanitizeUserWrite(user) }) },
      update: { before: async (user) => ({ data: sanitizeUserWrite(user) }) },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    // Off on purpose: a cached session cookie kept a deleted account signed in for its 5-minute lifetime.
    cookieCache: { enabled: false },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 10 },
      "/request-password-reset": { window: 300, max: 3 },
      "/reset-password": { window: 300, max: 5 },
      "/change-password": { window: 60, max: 5 },
      "/update-user": { window: 60, max: 20 },
    },
  },
  advanced: { useSecureCookies: (process.env.BETTER_AUTH_URL ?? "").startsWith("https://") },
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
