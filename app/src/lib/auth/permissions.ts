import type { Role } from "./session";
import { ADMINS, type Access } from "./roles";
import { ACCESS } from "@/shared/access";

export type { Access };

export const RESOURCE_ACCESS: Record<string, Access> = Object.fromEntries(
  Object.entries(ACCESS).map(([key, v]) => [key, v.access]),
);

// Non-resource pages and which roles may open them
export const PAGE_ACCESS: { prefix: string; roles: Role[] }[] = [
  { prefix: "/admin/campus-settings", roles: ADMINS },
  { prefix: "/admin/grades-levels", roles: ADMINS },
  { prefix: "/admin/curricula", roles: ADMINS },
  { prefix: "/admin/academic-calendar", roles: ADMINS },
  { prefix: "/admin/settings", roles: ["SUPER_ADMIN"] },
  { prefix: "/admin/finance", roles: ADMINS },
];

export function canRead(role: Role, resource: string) {
  return !!RESOURCE_ACCESS[resource]?.read.includes(role);
}
export function canWrite(role: Role, resource: string) {
  return !!RESOURCE_ACCESS[resource]?.write.includes(role);
}

// Used by middleware: can this role open this path at all?
export function canOpenPath(role: Role, pathname: string) {
  const page = PAGE_ACCESS.find((p) => pathname.startsWith(p.prefix));
  if (page) return page.roles.includes(role);
  const [, first, second, third] = pathname.split("/");
  if (first && RESOURCE_ACCESS[first]) {
    // /teachers (list, profile)  ->  read;  /teachers/new and /teachers/<id>/edit  ->  write
    return second === "new" || third === "edit" ? canWrite(role, first) : canRead(role, first);
  }
  return true;
}

export const isAdmin = (role: Role) => ADMINS.includes(role);
