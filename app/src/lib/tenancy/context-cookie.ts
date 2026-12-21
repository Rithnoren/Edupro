import { SignJWT, jwtVerify } from "jose";
import type { Role } from "@/lib/auth/session";

export const CONTEXT_COOKIE = "edupro_context";
const MAX_AGE_SECONDS = 60 * 60 * 12;

export type ContextCookie = { uid: string; campusId: string; schoolId: string; role: Role };

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET is missing or too short");
  return new TextEncoder().encode(s);
}

export async function signContextCookie(value: ContextCookie) {
  return new SignJWT({ ...value })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(secret());
}

/** Returns the claims only when the signature is valid and the cookie belongs to this user. */
export async function verifyContextCookie(token: string | undefined, uid: string): Promise<ContextCookie | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const claims = payload as unknown as ContextCookie;
    return claims.uid === uid && claims.campusId && claims.schoolId && claims.role ? claims : null;
  } catch {
    return null;
  }
}

export function contextCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  };
}
