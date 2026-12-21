import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { CONTEXT_COOKIE } from "@/lib/tenancy/context-cookie";

function signOut(req: Request, expired: boolean) {
  const res = NextResponse.redirect(new URL(expired ? "/login?error=permissions" : "/login", req.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  res.cookies.delete(CONTEXT_COOKIE);
  return res;
}

export async function GET(req: Request) {
  return signOut(req, true);
}

export async function POST(req: Request) {
  return signOut(req, false);
}
