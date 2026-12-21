import { ADMINS, ALL, type Access, type ScopeInput } from "@/lib/auth/roles";

export const access: Access = { read: ALL, write: ADMINS };

// What each non-admin role may see of this resource
export function scope({ role, pid }: ScopeInput): Record<string, unknown> {
  const myClass = { students: { some: { id: pid } } };
  const kids = { students: { some: { guardians: { some: { parentId: pid } } } } };
  if (role === "TEACHER") return { teacherId: pid };
  if (role === "STUDENT") return { class: myClass };
  if (role === "PARENT") return { class: kids };
  return {};
}
