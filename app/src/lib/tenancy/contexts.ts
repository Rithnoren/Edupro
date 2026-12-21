import type { Role } from "@/lib/auth/session";

export type ScopeType = "ORGANIZATION" | "SCHOOL" | "CAMPUS";

export type Assignment = {
  role: Role;
  scope: ScopeType;
  organizationId: string;
  schoolId: string | null;
  campusId: string | null;
};

export type CampusRow = {
  id: string;
  name: string;
  active: boolean;
  schoolId: string;
  schoolName: string;
  organizationId: string;
  organizationName: string;
  organizationActive: boolean;
};

export type TenantContext = {
  organizationId: string;
  organizationName: string;
  schoolId: string;
  schoolName: string;
  campusId: string;
  campusName: string;
  role: Role;
  scope: ScopeType;
  available: boolean;
};

// Highest first: when several assignments cover a campus, the first role in this list wins.
export const ROLE_PRECEDENCE: Role[] = ["SUPER_ADMIN", "CAMPUS_ADMIN", "STAFF", "TEACHER", "PARENT", "STUDENT"];

const rank = (role: Role) => ROLE_PRECEDENCE.indexOf(role);

function covers(assignment: Assignment, campus: CampusRow) {
  if (assignment.organizationId !== campus.organizationId) return false;
  if (assignment.scope === "ORGANIZATION") return true;
  if (assignment.schoolId !== campus.schoolId) return false;
  return assignment.scope === "SCHOOL" || assignment.campusId === campus.id;
}

/** One context per campus the assignments reach, carrying the highest role that covers it. */
export function buildContexts(assignments: Assignment[], campuses: CampusRow[]): TenantContext[] {
  const contexts: TenantContext[] = [];
  for (const campus of campuses) {
    const matching = assignments.filter((a) => covers(a, campus));
    if (!matching.length) continue;
    const best = matching.reduce((a, b) => (rank(b.role) < rank(a.role) ? b : a));
    contexts.push({
      organizationId: campus.organizationId,
      organizationName: campus.organizationName,
      schoolId: campus.schoolId,
      schoolName: campus.schoolName,
      campusId: campus.id,
      campusName: campus.name,
      role: best.role,
      scope: best.scope,
      available: campus.active && campus.organizationActive,
    });
  }
  return contexts.sort(
    (a, b) =>
      a.organizationName.localeCompare(b.organizationName) ||
      a.schoolName.localeCompare(b.schoolName) ||
      a.campusName.localeCompare(b.campusName),
  );
}

export type LegacyUser = {
  role: Role;
  schoolId: string;
  organizationId: string;
  campusId: string | null;
  extraCampusIds: string[];
};

/** Assignments for users that have none: the old single-role plus campus mapping. */
export function legacyAssignments(user: LegacyUser): Assignment[] {
  if (user.role === "SUPER_ADMIN") {
    return [
      {
        role: user.role,
        scope: "SCHOOL",
        organizationId: user.organizationId,
        schoolId: user.schoolId,
        campusId: null,
      },
    ];
  }
  const ids = new Set([...(user.campusId ? [user.campusId] : []), ...user.extraCampusIds]);
  return [...ids].map((campusId) => ({
    role: user.role,
    scope: "CAMPUS" as const,
    organizationId: user.organizationId,
    schoolId: user.schoolId,
    campusId,
  }));
}

/** Contexts that can actually be entered. */
export const availableContexts = (contexts: TenantContext[]) => contexts.filter((c) => c.available);

/** The requested campus if it is still available, otherwise the only context, otherwise nothing. */
export function pickContext(available: TenantContext[], campusId?: string): TenantContext | undefined {
  return available.find((c) => c.campusId === campusId) ?? (available.length === 1 ? available[0] : undefined);
}
