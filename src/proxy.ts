import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/server/auth";
import { validImportToken } from "@/lib/server/importToken";

const AUTH_ONLY = ["/library", "/account"];
const GUEST_ONLY = ["/login", "/signup"];
const PUBLIC_API = ["/api/auth", "/api/ncert/cover"];

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

async function sessionState(request: NextRequest): Promise<"live" | "stale" | "unknown"> {
  try {
    return (await auth.api.getSession({ headers: request.headers, query: { disableRefresh: true } })) ? "live" : "stale";
  } catch {
    return "unknown";
  }
}

function clearAuthCookies(request: NextRequest, response: NextResponse) {
  for (const { name } of request.cookies.getAll()) {
    if (name.includes("better-auth.")) response.cookies.set(name, "", { maxAge: 0, path: "/", secure: name.startsWith("__Secure-") });
  }
  return response;
}

// Only checks that a session cookie exists; every route handler verifies the session itself.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const hasCookie = Boolean(getSessionCookie(request));

  if (under(pathname, "/api")) {
    if (PUBLIC_API.some((p) => under(pathname, p)) || hasCookie) return NextResponse.next();
    if (pathname === "/api/ncert/import" && validImportToken(request.headers.get("x-import-token"))) return NextResponse.next();
    return NextResponse.json({ error: "Please log in.", code: "auth" }, { status: 401 });
  }
  if (AUTH_ONLY.some((p) => under(pathname, p)) && !hasCookie) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  // A stale cookie would bounce /login -> /library -> /login forever, so only a verified session redirects.
  if (hasCookie && GUEST_ONLY.includes(pathname)) {
    const state = await sessionState(request);
    if (state === "live") return NextResponse.redirect(new URL("/library", request.url));
    return state === "stale" ? clearAuthCookies(request, NextResponse.next()) : NextResponse.next();
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/library/:path*", "/account/:path*", "/login", "/signup", "/api/:path*"],
};
