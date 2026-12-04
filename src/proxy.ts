import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/server/admin";
import { auth } from "@/lib/server/auth";
import { validImportToken } from "@/lib/server/importToken";

const STUDENT_ONLY = ["/library"];
const SIGNED_IN = ["/account"];
const TEACHER_GUEST = ["/teacher/login", "/teacher/signup"];
const GUEST_ONLY = ["/login", "/signup", ...TEACHER_GUEST];
const PUBLIC_API = ["/api/auth", "/api/ncert/cover"];

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

type Viewer = { role: "student" | "teacher"; email: string; emailVerified: boolean };

async function viewer(request: NextRequest): Promise<Viewer | "stale" | "unknown"> {
  try {
    const session = await auth.api.getSession({ headers: request.headers, query: { disableRefresh: true } });
    if (!session) return "stale";
    const u = session.user as { role?: unknown; email: string; emailVerified: boolean };
    return { role: u.role === "teacher" ? "teacher" : "student", email: u.email, emailVerified: u.emailVerified };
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

function toLogin(request: NextRequest, page: string, stale: boolean) {
  const url = new URL(page, request.url);
  url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  const res = NextResponse.redirect(url);
  return stale ? clearAuthCookies(request, res) : res;
}

const home = (v: Viewer) => (v.role === "teacher" ? "/teacher" : "/library");

// Pages behind a Suspense boundary answer 200 even when they call notFound(), so the admin 404 has to happen here.
const notFound = (request: NextRequest) => NextResponse.rewrite(new URL("/_not-found-admin", request.url), { status: 404 });

// Route handlers and pages check the session again; this only routes people to the right app.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasCookie = Boolean(getSessionCookie(request));

  if (under(pathname, "/api")) {
    // Sign-up reports a taken username itself; an open lookup would let anyone list which usernames exist.
    if (pathname === "/api/auth/is-username-available") return NextResponse.json({ error: "Not found." }, { status: 404 });
    if (PUBLIC_API.some((p) => under(pathname, p)) || hasCookie) return NextResponse.next();
    if (pathname === "/api/ncert/import" && validImportToken(request.headers.get("x-import-token"))) return NextResponse.next();
    return NextResponse.json({ error: "Please log in.", code: "auth" }, { status: 401 });
  }

  if (under(pathname, "/admin")) {
    if (!hasCookie) return notFound(request);
    const v = await viewer(request);
    return typeof v === "object" && isAdmin(v) ? NextResponse.next() : notFound(request);
  }

  // A stale cookie would bounce /login -> /library -> /login forever, so only a verified session redirects.
  if (GUEST_ONLY.includes(pathname)) {
    if (!hasCookie) return NextResponse.next();
    const v = await viewer(request);
    if (typeof v === "object") return NextResponse.redirect(new URL(home(v), request.url));
    return v === "stale" ? clearAuthCookies(request, NextResponse.next()) : NextResponse.next();
  }

  const studentArea = STUDENT_ONLY.some((p) => under(pathname, p)) || SIGNED_IN.some((p) => under(pathname, p));
  const teacherArea = under(pathname, "/teacher");
  if (!studentArea && !teacherArea) return NextResponse.next();
  const loginPage = teacherArea ? "/teacher/login" : "/login";
  if (!hasCookie) return toLogin(request, loginPage, false);
  const v = await viewer(request);
  if (v === "stale") return toLogin(request, loginPage, true);
  if (v === "unknown") return NextResponse.next();
  if (STUDENT_ONLY.some((p) => under(pathname, p)) && v.role === "teacher") return NextResponse.redirect(new URL("/teacher", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/library/:path*", "/account/:path*", "/teacher/:path*", "/admin/:path*", "/login", "/signup", "/api/:path*"],
};
