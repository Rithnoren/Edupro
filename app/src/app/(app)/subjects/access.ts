import { ADMINS, ALL, type Access } from "@/lib/auth/roles";

export const access: Access = { read: ALL, write: ADMINS };
