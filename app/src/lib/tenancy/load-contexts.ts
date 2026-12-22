import { prisma } from "@/lib/db";
import type { Role } from "@/lib/auth/session";
import { buildContexts, legacyAssignments, type Assignment, type TenantContext } from "./contexts";

/** Every campus context the user may enter, from role assignments or the legacy mapping. */
export async function loadContexts(userId: string): Promise<TenantContext[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      active: true,
      role: true,
      schoolId: true,
      campusId: true,
      managedRoleAssignments: true,
      school: { select: { organizationId: true } },
      campusAssignments: { select: { campusId: true } },
      parent: { select: { id: true } },
      roleAssignments: {
        where: { active: true },
        select: { role: true, scope: true, organizationId: true, schoolId: true, campusId: true },
      },
    },
  });
  const organizationId = user?.school.organizationId;
  if (!user || !user.active || !organizationId) return [];

  const assignments: Assignment[] =
    user.managedRoleAssignments || user.roleAssignments.length > 0
      ? user.roleAssignments.map((a) => ({ ...a, role: a.role as Role }))
      : legacyAssignments({
          role: user.role as Role,
          schoolId: user.schoolId,
          organizationId,
          campusId: user.campusId,
          extraCampusIds: user.campusAssignments.map((c) => c.campusId),
        });

  // A guardian reaches the campuses of their linked children.
  if (user.parent) {
    const children = await prisma.student.findMany({
      where: { archivedAt: null, guardians: { some: { parentId: user.parent.id } } },
      select: { campusId: true },
    });
    for (const campusId of new Set(children.map((c) => c.campusId))) {
      assignments.push({ role: "PARENT", scope: "CAMPUS", organizationId, schoolId: user.schoolId, campusId });
    }
  }
  if (!assignments.length) return [];

  const organizationIds = [
    ...new Set(assignments.filter((a) => a.scope === "ORGANIZATION").map((a) => a.organizationId)),
  ];
  const schoolIds = [...new Set(assignments.filter((a) => a.scope === "SCHOOL" && a.schoolId).map((a) => a.schoolId!))];
  const campusIds = [...new Set(assignments.filter((a) => a.scope === "CAMPUS" && a.campusId).map((a) => a.campusId!))];
  const campuses = await prisma.campus.findMany({
    where: {
      OR: [
        { school: { organizationId: { in: organizationIds } } },
        { schoolId: { in: schoolIds } },
        { id: { in: campusIds } },
      ],
    },
    select: {
      id: true,
      name: true,
      active: true,
      schoolId: true,
      school: { select: { name: true, organizationId: true, organization: { select: { name: true, active: true } } } },
    },
  });
  return buildContexts(
    assignments,
    campuses.flatMap((c) =>
      c.school.organizationId && c.school.organization
        ? [
            {
              id: c.id,
              name: c.name,
              active: c.active,
              schoolId: c.schoolId,
              schoolName: c.school.name,
              organizationId: c.school.organizationId,
              organizationName: c.school.organization.name,
              organizationActive: c.school.organization.active,
            },
          ]
        : [],
    ),
  );
}
