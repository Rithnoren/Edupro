import { Prisma } from "@prisma/client";
import type { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/session";
import { multiTenantEnabled } from "@/lib/tenancy/flag";
import { respond } from "@/lib/tenancy/http";
import { isAcademicSetupConflict } from "@/lib/academic/setup-lock";
import { SetupError, type SetupActor } from "./errors";

type Auth = { error: NextResponse; actor?: undefined } | { actor: SetupActor; error?: undefined };

/** Guard for /api/v1/setup: single-school mode and an active school administrator. Never redirects. */
export async function requireSchoolAdmin(req: NextRequest): Promise<Auth> {
  if (multiTenantEnabled()) return { error: respond({ error: "Not available in multi-tenant mode." }, 404) };
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) return { error: respond({ error: "Sign in required." }, 401) };
  const user = await prisma.user.findFirst({
    where: { id: session.uid, schoolId: session.schoolId, active: true },
    select: { role: true },
  });
  if (!user || user.role !== session.role) return { error: respond({ error: "Sign in again." }, 401) };
  if (user.role !== "SUPER_ADMIN") return { error: respond({ error: "Not allowed." }, 403) };
  return { actor: { uid: session.uid, schoolId: session.schoolId } };
}

export function setupFailure(error: unknown) {
  if (error instanceof SetupError) return respond({ error: error.message }, error.status);
  if (isAcademicSetupConflict(error))
    return respond({ error: "The record changed at the same time. Please try again." }, 409);
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
    return respond({ error: "A record with that name already exists." }, 409);
  console.error("Setup API error:", error);
  return respond({ error: "Unable to complete the setup request." }, 500);
}
