import { redirect } from "next/navigation";
import { getCtx } from "@/lib/auth/context";

export const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
export const go = (path: string, error?: string): never => redirect(error ? `${path}?error=${encodeURIComponent(error)}` : path);

export async function superAdmin() {
  const ctx = await getCtx();
  if (ctx.role !== "SUPER_ADMIN") redirect("/?denied=1");
  return ctx;
}
