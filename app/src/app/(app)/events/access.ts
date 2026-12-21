import { ADMINS, ALL, type Access, type ScopeInput } from "@/lib/auth/roles";
import { audienceClasses } from "@/lib/auth/academic-scope";

export const access: Access = { read: ALL, write: ADMINS };

export function scope(input: ScopeInput): Record<string, unknown> {
  if (input.role === "SUPER_ADMIN" || input.role === "CAMPUS_ADMIN") return {};
  const classes = audienceClasses(input);
  return classes ? { OR: [{ classId: null }, { class: classes }] } : { classId: null };
}
