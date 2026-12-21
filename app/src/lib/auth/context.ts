import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { ACCESS } from "@/shared/access";
import { canOpenPath } from "./permissions";
import { multiTenantEnabled } from "@/lib/tenancy/flag";
import { availableContexts, pickContext } from "@/lib/tenancy/contexts";
import { loadContexts } from "@/lib/tenancy/load-contexts";
import { CONTEXT_COOKIE, verifyContextCookie } from "@/lib/tenancy/context-cookie";
import { SESSION_COOKIE, verifySession, type SessionPayload } from "./session";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Ctx = SessionPayload & {
  activeCampusId: string | null;
  allowedCampusIds: string[];
  organizationId: string | null;
  contextCount: number;
};

export async function getSession() {
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value);
}

const profileSelect = {
  name: true,
  email: true,
  role: true,
  campusId: true,
  teacher: { select: { id: true } },
  student: { select: { id: true, archivedAt: true } },
  parent: { select: { id: true } },
} as const;

/** Multi-tenant resolution: the campus (and its school and role) come from the user's chosen context. */
async function getTenantCtx(session: SessionPayload): Promise<Ctx> {
  const user = await prisma.user.findFirst({
    where: { id: session.uid, schoolId: session.schoolId, active: true },
    select: profileSelect,
  });
  if (!user || (user.role === "STUDENT" && user.student?.archivedAt)) redirect("/api/logout?reason=permissions");
  const contexts = availableContexts(await loadContexts(session.uid));
  const chosen = await verifyContextCookie((await cookies()).get(CONTEXT_COOKIE)?.value, session.uid);
  const selected = pickContext(contexts, chosen?.campusId);
  if (!selected) redirect(contexts.length ? "/select-context" : "/api/logout?reason=permissions");
  // Middleware only has the cookie's role; the database role decides whether this page may be opened.
  const pathname = (await headers()).get("x-pathname");
  if (pathname && !canOpenPath(selected.role, pathname)) redirect("/?denied=1");
  const profileId =
    selected.role === "TEACHER"
      ? (user.teacher?.id ?? null)
      : selected.role === "STUDENT"
        ? (user.student?.id ?? null)
        : selected.role === "PARENT"
          ? (user.parent?.id ?? null)
          : null;
  if (["TEACHER", "STUDENT", "PARENT"].includes(selected.role) && !profileId)
    redirect("/api/logout?reason=permissions");
  return {
    ...session,
    role: selected.role,
    schoolId: selected.schoolId,
    name: user.name,
    email: user.email,
    campusId: user.campusId,
    profileId,
    activeCampusId: selected.campusId,
    allowedCampusIds: [selected.campusId],
    organizationId: selected.organizationId,
    contextCount: contexts.length,
  };
}

export async function getCtx(): Promise<Ctx> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (multiTenantEnabled()) return getTenantCtx(session);
  const user = await prisma.user.findFirst({
    where: { id: session.uid, schoolId: session.schoolId, active: true },
    select: profileSelect,
  });
  if (!user || user.role !== session.role || (user.role === "STUDENT" && user.student?.archivedAt))
    redirect("/api/logout?reason=permissions");
  // The app runs one school with one campus: the school's first active campus.
  const campus = await prisma.campus.findFirst({
    where: { schoolId: session.schoolId, active: true },
    select: { id: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const activeCampusId = campus?.id ?? null;
  const allowedCampusIds = activeCampusId ? [activeCampusId] : [];
  const profileId =
    user.role === "TEACHER"
      ? (user.teacher?.id ?? null)
      : user.role === "STUDENT"
        ? (user.student?.id ?? null)
        : user.role === "PARENT"
          ? (user.parent?.id ?? null)
          : null;
  if (["TEACHER", "STUDENT", "PARENT"].includes(user.role) && !profileId) redirect("/api/logout?reason=permissions");
  return {
    ...session,
    name: user.name,
    email: user.email,
    campusId: user.campusId,
    profileId,
    activeCampusId,
    allowedCampusIds,
    organizationId: null,
    contextCount: 1,
  };
}

export const campusWhere = (ctx: Ctx) => ({
  campus: { schoolId: ctx.schoolId },
  campusId: ctx.activeCampusId ?? { in: ctx.allowedCampusIds },
});

/**
 * Role based row filters layered on top of the campus filter.
 * The rules for each resource live in src/app/(app)/<resource>/access.ts.
 */
export function roleWhere(resource: string, ctx: Ctx): Record<string, unknown> {
  const scope = ACCESS[resource]?.scope;
  return scope ? scope({ role: ctx.role, pid: ctx.profileId ?? "__none__" }) : {};
}

/** Combines a base filter with campus + role scoping without letting either override the other. */
export function scoped(ctx: Ctx, resource: string, base: Record<string, unknown> = {}): any {
  const campusIds = ctx.activeCampusId ? [ctx.activeCampusId] : ctx.allowedCampusIds;
  const schoolScope =
    resource === "users"
      ? {
          schoolId: ctx.schoolId,
          ...(ctx.activeCampusId
            ? {
                OR: [
                  { campusId: ctx.activeCampusId },
                  { campusAssignments: { some: { campusId: ctx.activeCampusId } } },
                ],
              }
            : ctx.role === "SUPER_ADMIN"
              ? {}
              : {
                  OR: [
                    { campusId: { in: ctx.allowedCampusIds } },
                    { campusAssignments: { some: { campusId: { in: ctx.allowedCampusIds } } } },
                  ],
                }),
        }
      : resource === "teachers"
        ? {
            user: { schoolId: ctx.schoolId },
            OR: [
              { campusId: { in: campusIds } },
              { user: { campusAssignments: { some: { campusId: { in: campusIds } } } } },
            ],
          }
        : ["results", "attendance"].includes(resource) && ["STUDENT", "PARENT"].includes(ctx.role)
          ? { campus: { schoolId: ctx.schoolId } }
          : campusWhere(ctx);
  return { AND: [base, schoolScope, roleWhere(resource, ctx)] };
}

export async function audit(ctx: Ctx, action: string, entity: string, entityId?: string) {
  await prisma.auditLog.create({
    data: { userId: ctx.uid, schoolId: ctx.schoolId, action, entity, entityId, campusId: ctx.activeCampusId },
  });
}
