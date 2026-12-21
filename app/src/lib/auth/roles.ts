import type { Role } from "./session";

export const ADMINS: Role[] = ["SUPER_ADMIN", "CAMPUS_ADMIN"];
export const ALL: Role[] = ["SUPER_ADMIN", "CAMPUS_ADMIN", "TEACHER", "STUDENT", "PARENT", "STAFF"];
export const STAFFISH: Role[] = [...ADMINS, "TEACHER", "STAFF"];

export const roleLabel = (role: Role) =>
  role === "SUPER_ADMIN" ? "Global admin" : role === "CAMPUS_ADMIN" ? "Branch admin" : role.replace("_", " ");

export type Access = { read: Role[]; write: Role[] };

// Extra row filter applied on top of the campus filter for non-admin roles
export type ScopeInput = { role: Role; pid: string };
export type Scope = (input: ScopeInput) => Record<string, unknown>;
