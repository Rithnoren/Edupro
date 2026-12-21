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
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (isPublic) return NextResponse.redirect(new URL("/", req.url));

  // With multi-tenant mode on, the role is the one held in the selected campus (kept current by getCtx).
  const context = multiTenantEnabled()
    ? await verifyContextCookie(req.cookies.get(CONTEXT_COOKIE)?.value, session.uid)
    : null;
  if (!canOpenPath(context?.role ?? session.role, pathname)) {
    return NextResponse.redirect(new URL("/?denied=1", req.url));
  }

  const res = NextResponse.next();
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "same-origin");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
