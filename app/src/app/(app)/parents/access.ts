import { ADMINS, type Access, type ScopeInput } from "@/lib/auth/roles";
import { teacherStudents } from "@/lib/auth/academic-scope";

export const access: Access = { read: [...ADMINS, "TEACHER"], write: ADMINS };

export function scope({ role, pid }: ScopeInput): Record<string, unknown> {
  if (role === "TEACHER") return { guardianLinks: { some: { student: teacherStudents(pid) } } };
  return role === "STAFF" ? { id: "__none__" } : {};
}
