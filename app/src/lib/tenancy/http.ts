import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession, type SessionPayload } from "@/lib/auth/session";
import { multiTenantEnabled } from "./flag";

export const noStore = { "Cache-Control": "no-store" };

export const respond = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

type Auth = { error: NextResponse; session?: undefined } | { session: SessionPayload; error?: undefined };

/** Shared guard for the /api/v1 routes: feature flag and signed-in session. */
export async function requireSession(req: NextRequest): Promise<Auth> {
  if (!multiTenantEnabled()) return { error: respond({ error: "Multi-tenant mode is not enabled." }, 404) };
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return { error: respond({ error: "Sign in required." }, 401) };
  return { session };
}

/** Same-origin JSON check used by every mutating API route. */
export function invalidMutation(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  const wrongOrigin = origin && (!host || origin !== `${req.nextUrl.protocol}//${host}`);
  const notJson = req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json";
  return wrongOrigin || notJson ? respond({ error: "Invalid request origin or content type." }, 403) : null;
}

/** Parses a small JSON body; returns a 400/413 response on failure. */
export async function readJson(req: NextRequest): Promise<{ value: unknown } | { error: NextResponse }> {
  const body = await req.text();
  if (body.length > 65_536) return { error: respond({ error: "Request is too large." }, 413) };
  try {
    return { value: JSON.parse(body) };
  } catch {
    return { error: respond({ error: "Invalid JSON." }, 400) };
  }
}
