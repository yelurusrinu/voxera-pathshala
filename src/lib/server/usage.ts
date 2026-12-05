import { query } from "./db";
import { errorResponse, HttpError } from "./session";

export type UsageKind = "voice" | "teach" | "insight" | "upload" | "import" | "tool";

const DEFAULTS: Record<UsageKind, number> = {
  voice: 60,
  teach: 200,
  insight: 100,
  upload: 10,
  import: 20,
  tool: 1500,
};

const LABELS: Record<UsageKind, string> = {
  voice: "voice sessions",
  teach: "teaching board lessons",
  insight: "notes and translations",
  upload: "book uploads",
  import: "NCERT book downloads",
  tool: "book lookups",
};

export const USAGE_KINDS = Object.keys(DEFAULTS) as UsageKind[];

const TODAY = "(now() at time zone 'utc')::date";

export function dailyLimit(kind: UsageKind): number {
  const text = process.env[`LIMIT_${kind.toUpperCase()}_PER_DAY`]?.trim();
  const raw = text ? Number(text) : NaN;
  return Number.isInteger(raw) && raw >= 0 ? raw : DEFAULTS[kind];
}

// pg sends params untyped; without the casts $3 <= $4 resolves as text, not int.
export async function consume(userId: string, kind: UsageKind, amount = 1): Promise<void> {
  const limit = dailyLimit(kind);
  const rows = await query<{ count: number }>(
    `insert into usage (user_id, day, kind, count)
     select $1::text, ${TODAY}, $2::text, $3::int where $3::int <= $4::int
     on conflict (user_id, day, kind) do update set count = usage.count + excluded.count
     where usage.count + excluded.count <= $4::int
     returning count`,
    [userId, kind, amount, limit],
  );
  if (rows.length === 0) {
    throw new HttpError(429, "limit", `You've used today's ${LABELS[kind]} (${limit} a day). It resets at midnight UTC.`);
  }
}

export async function spend(userId: string, kind: UsageKind, amount = 1): Promise<Response | null> {
  try {
    await consume(userId, kind, amount);
    return null;
  } catch (err) {
    return errorResponse(err);
  }
}

export async function refund(userId: string, kind: UsageKind, amount = 1): Promise<void> {
  await query(
    `update usage set count = greatest(0, count - $3::int) where user_id = $1::text and day = ${TODAY} and kind = $2::text`,
    [userId, kind, amount],
  ).catch((err) => console.error("usage refund failed", kind, err instanceof Error ? err.message : err));
}

export async function usageToday(userId: string): Promise<Record<UsageKind, { used: number; limit: number }>> {
  const rows = await query<{ kind: UsageKind; count: number }>(`select kind, count from usage where user_id = $1 and day = ${TODAY}`, [userId]);
  const used = new Map(rows.map((r) => [r.kind, r.count]));
  return Object.fromEntries(USAGE_KINDS.map((k) => [k, { used: used.get(k) ?? 0, limit: dailyLimit(k) }])) as Record<
    UsageKind,
    { used: number; limit: number }
  >;
}

export async function lastVoiceCharge(userId: string): Promise<Date | null> {
  try {
    const rows = await query<{ charged_at: Date }>(`select charged_at from voice_charges where user_id = $1`, [userId]);
    return rows[0]?.charged_at ?? null;
  } catch (err) {
    console.error("voice charge lookup failed", err instanceof Error ? err.message : err);
    return null;
  }
}

export async function noteVoiceCharge(userId: string): Promise<void> {
  await query(
    `insert into voice_charges (user_id, charged_at) values ($1, now())
     on conflict (user_id) do update set charged_at = excluded.charged_at`,
    [userId],
  ).catch((err) => console.error("voice charge record failed", err instanceof Error ? err.message : err));
}
