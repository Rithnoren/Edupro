import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/session";
import { canOpenPath } from "@/lib/auth/permissions";
import { CONTEXT_COOKIE, verifyContextCookie } from "@/lib/tenancy/context-cookie";
import { multiTenantEnabled } from "@/lib/tenancy/flag";

const PUBLIC = ["/login"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/api/health") return NextResponse.next();
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const isPublic = PUBLIC.some((p) => pathname.startsWith(p));

  if (!session) {
    if (isPublic) return NextResponse.next();
    // API clients need a status code, not the sign-in page. Logout is a browser navigation.
    if (pathname.startsWith("/api/") && pathname !== "/api/logout") {
      return NextResponse.json(
        { error: "Sign in required." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (isPublic) return NextResponse.redirect(new URL("/", req.url));

  // Middleware only has the cookie's role for a coarse check; getCtx re-checks with the database role.
  const context = multiTenantEnabled()
    ? await verifyContextCookie(req.cookies.get(CONTEXT_COOKIE)?.value, session.uid)
    : null;
  if (!canOpenPath(context?.role ?? session.role, pathname)) {
    return NextResponse.redirect(new URL("/?denied=1", req.url));
  }

  // Always overwrite: getCtx trusts this header, so a client-supplied one must never pass through.
  const headers = new Headers(req.headers);
  headers.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
