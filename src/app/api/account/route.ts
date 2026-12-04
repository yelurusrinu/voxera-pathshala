import { forgetBook } from "@/lib/book/store";
import { readJson } from "@/lib/server/body";
import { auth } from "@/lib/server/auth";
import { query, transaction } from "@/lib/server/db";
import { parseProfilePatch } from "@/lib/server/profileFields";
import { crossOrigin, errorResponse, HttpError, requireUser, sameOrigin, toCurrentUser } from "@/lib/server/session";
import { usageToday } from "@/lib/server/usage";
import { readUploads, removeUpload } from "@/lib/upload/registry";

const NO_STORE = { "Cache-Control": "no-store" };

// Runs after the rows are gone; a second pass catches an upload that finished while the first pass ran.
async function removeOwnedUploads(userId: string) {
  for (let pass = 0; pass < 2; pass++) {
    for (const entry of (await readUploads()).filter((e) => e.owner === userId)) {
      await removeUpload(entry.id, userId).catch((err) => console.error("upload removal failed", entry.id, err instanceof Error ? err.message : err));
      forgetBook(entry.id);
    }
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    if (user instanceof Response) return user;
    return Response.json({ user, usage: await usageToday(user.id) }, { headers: NO_STORE });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    if (!sameOrigin(request)) return crossOrigin();
    const user = await requireUser(request);
    if (user instanceof Response) return user;
    const raw = await readJson(request, 16 * 1024);
    if (raw instanceof Response) return raw;
    const patch = parseProfilePatch(raw);
    if (typeof patch === "string") throw new HttpError(400, "bad_request", patch);
    const { role, ...profile } = patch;
    if (role && role !== user.role) throw new HttpError(400, "bad_request", "Student and teacher accounts are separate. Make a new account for the other one.");
    if (user.role === "teacher") delete profile.grade;
    else if ("school" in profile || "subjects" in profile) throw new HttpError(400, "bad_request", "Only teacher accounts have a school and subjects.");
    if (Object.keys(profile).length) await auth.api.updateUser({ headers: request.headers, body: profile });
    const [row] = await query<Parameters<typeof toCurrentUser>[0]>(
      'select id, email, name, grade, medium, role, "emailVerified", username, school, subjects, teacher_status from "user" where id = $1',
      [user.id],
    );
    if (!row) throw new HttpError(404, "not_found", "Your account no longer exists.");
    return Response.json({ user: toCurrentUser(row) }, { headers: NO_STORE });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(request: Request) {
  try {
    if (!sameOrigin(request)) return crossOrigin();
    const user = await requireUser(request);
    if (user instanceof Response) return user;
    const body = await readJson(request, 16 * 1024);
    if (body instanceof Response) return body;
    if ((body as { confirm?: unknown } | null)?.confirm !== "DELETE") throw new HttpError(400, "confirm", "Type DELETE to confirm.");

    await transaction(async (tx) => {
      for (const table of ["user_state", "usage", "progress", "test_attempts", "doubts", "teach_done"]) await tx(`delete from ${table} where user_id = $1`, [user.id]);
      await tx('delete from session where "userId" = $1', [user.id]);
      await tx('delete from account where "userId" = $1', [user.id]);
      await tx("delete from verification where identifier = $1 or value = $2", [user.email, user.id]);
      await tx('delete from "user" where id = $1', [user.id]);
    });
    await removeOwnedUploads(user.id);

    const res = new Response(null, { status: 204 });
    for (const cookie of (request.headers.get("cookie") ?? "").split(";")) {
      const name = cookie.split("=")[0]?.trim();
      if (name?.includes("better-auth.")) {
        res.headers.append("Set-Cookie", `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${name.startsWith("__Secure-") ? "; Secure" : ""}`);
      }
    }
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
