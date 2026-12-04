import { query, transaction } from "@/lib/server/db";
import { readCapped } from "@/lib/server/body";
import { crossOrigin, errorResponse, HttpError, requireUser, sameOrigin } from "@/lib/server/session";
import { MAX_BODY, MAX_KEYS, parseChanges } from "@/lib/server/state";

const MAX_TOTAL = 32 * 1024 * 1024;

// The header is set by src/lib/cloudSync.ts; a tab still showing a previous user must not write into the new session.
function checkTabUser(request: Request, userId: string, required = false) {
  const claimed = request.headers.get("x-voxera-user");
  if ((required && claimed === null) || (claimed !== null && claimed !== userId)) {
    throw new HttpError(409, "wrong_user", "You signed in as someone else in another tab.");
  }
}

async function readBody(request: Request): Promise<string> {
  const bytes = await readCapped(request, MAX_BODY);
  if (!bytes) throw new HttpError(413, "too_much", "Too much to save at once.");
  return new TextDecoder().decode(bytes);
}

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    if (user instanceof Response) return user;
    checkTabUser(request, user.id);
    const rows = await query<{ key: string; value: string; updated_at: Date }>(
      "select key, value, updated_at from user_state where user_id = $1",
      [user.id],
    );
    const updatedAt = rows.reduce<Date | null>((max, r) => (!max || r.updated_at > max ? r.updated_at : max), null);
    return Response.json(
      { state: Object.fromEntries(rows.map((r) => [r.key, r.value])), updatedAt: updatedAt?.toISOString() ?? null },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT(request: Request) {
  try {
    if (!sameOrigin(request)) return crossOrigin();
    const user = await requireUser(request);
    if (user instanceof Response) return user;
    checkTabUser(request, user.id, true);
    let body: unknown;
    try {
      body = JSON.parse(await readBody(request));
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, "bad_request", "Send the changes as JSON.");
    }
    const parsed = parseChanges(body);
    if (typeof parsed === "string") throw new HttpError(400, "bad_request", parsed);
    const { writes, deletes } = parsed;

    const updatedAt = await transaction(async (tx) => {
      await tx("select pg_advisory_xact_lock(hashtext($1))", [`user_state:${user.id}`]);
      if (deletes.length) await tx("delete from user_state where user_id = $1 and key = any($2)", [user.id, deletes]);
      if (writes.length) {
        const keys = writes.map((w) => w[0]);
        const [{ count, bytes }] = await tx<{ count: number; bytes: string }>(
          "select count(*)::int as count, coalesce(sum(length(value)), 0)::bigint as bytes from user_state where user_id = $1 and not (key = any($2))",
          [user.id, keys],
        );
        const incoming = writes.reduce((n, w) => n + w[1].length, 0);
        if (count + writes.length > MAX_KEYS || Number(bytes) + incoming > MAX_TOTAL) {
          throw new HttpError(413, "too_much", "Your saved data is full. Clear some old notes or conversations.");
        }
        await tx(
          `insert into user_state (user_id, key, value)
           select $1, k, v from unnest($2::text[], $3::text[]) as t(k, v)
           on conflict (user_id, key) do update set value = excluded.value, updated_at = now()`,
          [user.id, keys, writes.map((w) => w[1])],
        );
      }
      const [row] = await tx<{ now: Date }>("select now() as now");
      return row.now;
    });
    return Response.json({ updatedAt: updatedAt.toISOString() });
  } catch (err) {
    return errorResponse(err);
  }
}
