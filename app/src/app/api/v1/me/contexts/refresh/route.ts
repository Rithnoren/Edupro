import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/session";
import { CONTEXT_COOKIE, verifyContextCookie } from "@/lib/tenancy/context-cookie";
import { multiTenantEnabled } from "@/lib/tenancy/flag";
import { pickContext } from "@/lib/tenancy/contexts";
import { contextCookie, userContexts } from "@/lib/tenancy/select";

/**
 * Re-signs the context cookie for the user's current database state, then returns home.
 * It only ever selects a context the user is entitled to, so it is safe to open with GET.
 */
export async function GET(req: NextRequest) {
  const go = (path: string) => NextResponse.redirect(new URL(path, req.url), 303);
  if (!multiTenantEnabled()) return go("/");
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return go("/login");
  const { available } = await userContexts(session.uid);
  const chosen = await verifyContextCookie(req.cookies.get(CONTEXT_COOKIE)?.value, session.uid);
  const context = pickContext(available, chosen?.campusId);
  if (!context) return go(available.length ? "/select-context" : "/api/logout?reason=permissions");
  const res = go("/");
  const cookie = await contextCookie(session.uid, context);
  res.cookies.set(cookie.name, cookie.value, cookie.options);
  return res;
}
