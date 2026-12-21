import { ADMINS, type Access, type ScopeInput } from "@/lib/auth/roles";
import { teacherStudents } from "@/lib/auth/academic-scope";

export const access: Access = { read: [...ADMINS, "TEACHER", "STUDENT", "PARENT"], write: ADMINS };

// What each non-admin role may see of this resource
export function scope({ role, pid }: ScopeInput): Record<string, unknown> {
  if (role === "TEACHER") return teacherStudents(pid);
  if (role === "STUDENT") return { id: pid };
  if (role === "PARENT") return { guardians: { some: { parentId: pid } } };
  return role === "STAFF" ? { id: "__none__" } : {};
}
