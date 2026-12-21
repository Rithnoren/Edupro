import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "edupro_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;
export const REMEMBERED_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export type Role =
  | "SUPER_ADMIN"
  | "CAMPUS_ADMIN"
  | "TEACHER"
  | "STUDENT"
  | "PARENT"
  | "STAFF";

export type SessionPayload = {
  uid: string;
  name: string;
  email: string;
  role: Role;
  schoolId: string;
  campusId: string | null;
  profileId: string | null; // teacher / student / parent id
};

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET is missing or too short");
  return new TextEncoder().encode(s);
}

export async function signSession(
  payload: SessionPayload,
  maxAgeSeconds = SESSION_MAX_AGE_SECONDS,
) {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${maxAgeSeconds}s`)
    .sign(secret());
}

export async function verifySession(token?: string): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export function sessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export const defaultSessionCookieOptions = {
  ...sessionCookieOptions(),
};
