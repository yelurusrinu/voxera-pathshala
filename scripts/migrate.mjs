import { readdir, readFile } from "node:fs/promises";
import { getMigrations } from "better-auth/db/migration";
import { username } from "better-auth/plugins";
import pg from "pg";

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL first, e.g. DATABASE_URL=postgres://user:pass@localhost:5432/pathshala pnpm db:migrate");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
});

// Better Auth derives its tables from plugins, rateLimit.storage and user.additionalFields. Keep those identical to src/lib/server/auth.ts.
const options = {
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET ?? "migration-only-secret-not-used-for-sessions",
  emailAndPassword: { enabled: true },
  rateLimit: { enabled: true, storage: "database" },
  socialProviders: { google: { clientId: "x", clientSecret: "x" } },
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
  plugins: [username({ displayUsername: false })],
};

try {
  const { runMigrations, toBeCreated, toBeAdded } = await getMigrations(options);
  if (toBeCreated.length + toBeAdded.length) {
    await runMigrations();
    console.log(`Auth tables: ${toBeCreated.map((t) => t.table).join(", ") || "updated columns"}`);
  } else {
    console.log("Auth tables are up to date.");
  }
  const dir = new URL("../db/", import.meta.url);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort((a, b) => (a === "app.sql" ? -1 : b === "app.sql" ? 1 : a.localeCompare(b)));
  for (const f of files) {
    await pool.query(await readFile(new URL(f, dir), "utf8"));
    console.log(`${f} applied.`);
  }
} finally {
  await pool.end();
}
