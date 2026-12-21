import { ADMINS, type Access, type ScopeInput } from "@/lib/auth/roles";

export const access: Access = { read: [...ADMINS, "TEACHER", "STUDENT", "PARENT"], write: [...ADMINS, "TEACHER"] };

// What each non-admin role may see of this resource
export function scope({ role, pid }: ScopeInput): Record<string, unknown> {
  if (role === "TEACHER") return { OR: [
    { lesson: { teacherId: pid } },
    { student: { class: { supervisorId: pid } } },
  ] };
  if (role === "STUDENT") return { studentId: pid };
  if (role === "PARENT") return { student: { guardians: { some: { parentId: pid } } } };
  return role === "STAFF" ? { id: "__none__" } : {};
}
