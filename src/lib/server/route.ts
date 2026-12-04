import { readJson } from "./body";
import { HttpError } from "./httpError";
import { crossOrigin, errorResponse, requireUser, sameOrigin, type CurrentUser } from "./session";

const NO_STORE = { "Cache-Control": "no-store" };

export async function respond(
  request: Request,
  work: (user: CurrentUser) => Promise<unknown>,
  { write = false, status = 200 }: { write?: boolean; status?: number } = {},
): Promise<Response> {
  try {
    if (write && !sameOrigin(request)) return crossOrigin();
    const user = await requireUser(request);
    if (user instanceof Response) return user;
    const result = await work(user);
    if (result instanceof Response) return result;
    if (result === undefined) return new Response(null, { status: 204 });
    return Response.json(result, { status, headers: NO_STORE });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function jsonBody(request: Request, max = 16 * 1024): Promise<unknown> {
  const raw = await readJson(request, max);
  if (raw instanceof Response) throw new HttpError(413, "too_large", "The request is too large.");
  return raw;
}
