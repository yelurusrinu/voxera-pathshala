import { Pool, type QueryResultRow } from "pg";

const globalForPool = globalThis as unknown as { pathshalaPool?: Pool };

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  return url;
}

function poolMax(): number {
  const text = process.env.DATABASE_POOL_MAX?.trim();
  const raw = text ? Number(text) : NaN;
  return Number.isInteger(raw) && raw > 0 ? raw : 10;
}

export const pool: Pool =
  globalForPool.pathshalaPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: poolMax(),
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  });

if (process.env.NODE_ENV !== "production") globalForPool.pathshalaPool = pool;

export async function query<T extends QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  databaseUrl();
  const result = await pool.query<T>(text, values);
  return result.rows;
}

export type Tx = <T extends QueryResultRow>(text: string, values?: unknown[]) => Promise<T[]>;

export async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  databaseUrl();
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(async (text, values = []) => (await client.query(text, values)).rows);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
