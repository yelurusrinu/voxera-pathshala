import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { isLockedOut, isWrongPassword, loginKey, removeSquattingTeacher, type FailureStore } from "./authGuards";
import { verificationRequired } from "./classRules";
import { pool, query } from "./db";
import { DOOR_HEADER, newUserRow, readDoor, sessionRefusal } from "./doors";
import { actionEmail, sendMail } from "./email";
import { sanitizeUserWrite } from "./profileFields";
import { cleanUsername, isUsernameEmail } from "./username";

const google =
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, prompt: "select_account" as const } }
    : undefined;

export const googleEnabled = Boolean(google);

// Not awaited: a slow or failing send must not reveal whether an email has an account.
function deliver(mail: Parameters<typeof sendMail>[0]) {
  if (isUsernameEmail(mail.to)) return;
  void sendMail(mail).catch((err) => console.error("auth email failed", err instanceof Error ? err.message : err));
}

type HookContext = { path?: string; headers?: Headers; request?: Request } | null | undefined;

const pathOf = (ctx: HookContext) => ctx?.path ?? "";
const isSocial = (ctx: HookContext) => /^\/(callback|oauth2\/callback|sign-in\/social|link-social)/.test(pathOf(ctx));
const doorOf = (ctx: HookContext) => readDoor((ctx?.headers ?? ctx?.request?.headers)?.get(DOOR_HEADER));

const failures: FailureStore = {
  async count(key, since) {
    const [row] = await query<{ n: number }>("select count(*)::int as n from login_failures where key = $1 and at > $2", [key, since]);
    return row.n;
  },
  async record(key, at) {
    await query("insert into login_failures (key, at) values ($1, $2)", [key, at]);
    await query("delete from login_failures where at < now() - interval '1 day'");
  },
};

const lockKey = (path: string, body: unknown) => loginKey(path, body, process.env.BETTER_AUTH_SECRET ?? "");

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
    requireEmailVerification: verificationRequired(),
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
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      const mail = actionEmail({
        name: user.name || "there",
        intro: "Welcome to Voxera Pathshala. Please confirm your email address so you can log in.",
        button: "Confirm my email",
        url,
        outro: "The link works for 24 hours. If you did not sign up, you can ignore this email.",
      });
      deliver({ to: user.email, subject: "Confirm your email for Voxera Pathshala", ...mail });
    },
  },
  socialProviders: google,
  // No trustedProviders: trusting Google would let someone who pre-registered a victim's email keep access after the victim links Google.
  account: { accountLinking: { enabled: true } },
  user: {
    additionalFields: {
      grade: { type: "number", required: false, input: true },
      medium: { type: "string", required: false, defaultValue: "English", input: true },
      role: { type: "string", required: false, defaultValue: "student", input: true },
      school: { type: "string", required: false, input: true },
      subjects: { type: "string", required: false, input: true },
      teacher_status: { type: "string", required: false, input: false },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const key = lockKey(ctx.path, ctx.body);
      if (key && (await isLockedOut(failures, key))) {
        throw new APIError("TOO_MANY_REQUESTS", { message: "Too many wrong passwords for this account. Try again in 15 minutes, or reset your password.", code: "LOCKED" });
      }
      if (ctx.path === "/sign-up/email") {
        const gone = await removeSquattingTeacher((text, values) => query<{ id: string }>(text, values), (ctx.body as { email?: unknown } | undefined)?.email);
        if (gone) {
          await query("insert into audit_log (actor_id, action, target_id) values ('system', 'unverified_teacher_removed', $1)", [gone]);
          console.info(`[audit] removed unconfirmed teacher ${gone} so the email can sign up again`);
        }
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const key = lockKey(ctx.path, ctx.body);
      if (key && isWrongPassword(ctx.context.returned)) await failures.record(key, new Date());
    }),
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user, ctx) => {
          const row = newUserRow(sanitizeUserWrite(user), { social: isSocial(ctx as HookContext) });
          if (typeof row === "string") throw new APIError("BAD_REQUEST", { message: row });
          return { data: row };
        },
      },
      update: {
        // Hook results are merged into the update, so these fields can only be refused, not dropped.
        before: async (user, ctx) => {
          if (pathOf(ctx as HookContext) === "/update-user") {
            if ("role" in user) throw new APIError("BAD_REQUEST", { message: "Student and teacher accounts are separate. Make a new account for the other one." });
            if ("username" in user) throw new APIError("BAD_REQUEST", { message: "Usernames cannot be changed." });
          }
          return { data: sanitizeUserWrite(user) };
        },
      },
    },
    session: {
      create: {
        before: async (session, ctx) => {
          const [user] = await query<{ role: string | null; teacher_status: string | null }>('select role, teacher_status from "user" where id = $1', [session.userId]);
          const refusal = user ? sessionRefusal(user, doorOf(ctx as HookContext), isSocial(ctx as HookContext)) : null;
          if (refusal) throw new APIError("FORBIDDEN", { message: refusal.message, code: refusal.code });
          return { data: session };
        },
      },
    },
    account: {
      create: {
        before: async (account) => {
          if (account.providerId === "credential") return { data: account };
          const [user] = await query<{ role: string | null }>('select role from "user" where id = $1', [account.userId]);
          if (user?.role === "teacher") throw new APIError("FORBIDDEN", { message: "Teachers log in with their organization email and password.", code: "TEACHER_GOOGLE" });
          return { data: account };
        },
        // Google linking to an unconfirmed password account: whoever registered that password first must lose it, or they keep a way in.
        // In the after hook so a link that fails later does not cost the owner their password.
        after: async (account) => {
          if (account.providerId === "credential") return;
          const [user] = await query<{ emailVerified: boolean }>('select "emailVerified" from "user" where id = $1', [account.userId]);
          if (!user || user.emailVerified) return;
          await query(`delete from account where "userId" = $1 and "providerId" = 'credential'`, [account.userId]);
          await query('delete from session where "userId" = $1', [account.userId]);
          console.info(`[audit] removed the unconfirmed password login of user ${account.userId} when Google was linked`);
        },
      },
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
      "/sign-in/username": { window: 60, max: 5 },
      "/is-username-available": { window: 60, max: 3 },
      "/sign-up/email": { window: 60, max: 10 },
      "/send-verification-email": { window: 300, max: 3 },
      "/request-password-reset": { window: 300, max: 3 },
      "/reset-password": { window: 300, max: 5 },
      "/change-password": { window: 60, max: 5 },
      "/update-user": { window: 60, max: 20 },
    },
  },
  advanced: { useSecureCookies: (process.env.BETTER_AUTH_URL ?? "").startsWith("https://") },
  plugins: [
    username({ minUsernameLength: 3, maxUsernameLength: 20, usernameValidator: (name) => cleanUsername(name) === name, displayUsername: false }),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
