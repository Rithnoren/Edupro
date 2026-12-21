import { ADMINS, STAFFISH, type Access, type ScopeInput } from "@/lib/auth/roles";

export const access: Access = { read: [...STAFFISH, "STUDENT", "PARENT"], write: ADMINS };

// What each non-admin role may see of this resource
export function scope({ role, pid }: ScopeInput): Record<string, unknown> {
  const myClass = { students: { some: { id: pid } } };
  const kids = { students: { some: { guardians: { some: { parentId: pid } } } } };
  if (role === "STUDENT") return { lessons: { some: { class: myClass } } };
  if (role === "PARENT") return { lessons: { some: { class: kids } } };
  return {};
}
