import { ADMINS, type Access } from "@/lib/auth/roles";

export const access: Access = { read: ADMINS, write: ADMINS };
