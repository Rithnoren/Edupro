import { prisma } from "@/lib/db";
import { availableContexts, pickContext, type TenantContext } from "./contexts";
import { loadContexts } from "./load-contexts";
import { CONTEXT_COOKIE, contextCookieOptions, signContextCookie, verifyContextCookie } from "./context-cookie";

export async function userContexts(uid: string) {
  const all = await loadContexts(uid);
  return { all, available: availableContexts(all) };
}

/** The campus the user is allowed to enter, or null. Client-supplied ids are never trusted. */
export async function authorizeContext(uid: string, campusId: string): Promise<TenantContext | null> {
  const { available } = await userContexts(uid);
  return available.find((c) => c.campusId === campusId) ?? null;
}

export async function activeContext(uid: string, cookieValue: string | undefined) {
  const { all, available } = await userContexts(uid);
  const chosen = await verifyContextCookie(cookieValue, uid);
  return { contexts: all, active: pickContext(available, chosen?.campusId) ?? null };
}

export async function contextCookie(uid: string, context: TenantContext) {
  return {
    name: CONTEXT_COOKIE,
    value: await signContextCookie({ uid, campusId: context.campusId, schoolId: context.schoolId, role: context.role }),
    options: contextCookieOptions(),
  };
}

export async function recordContextSwitch(uid: string, context: TenantContext) {
  await prisma.auditLog.create({
    data: {
      userId: uid,
      schoolId: context.schoolId,
      campusId: context.campusId,
      action: "select-context",
      entity: "context",
      entityId: context.campusId,
    },
  });
}
