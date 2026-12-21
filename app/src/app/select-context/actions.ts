"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/context";
import { multiTenantEnabled } from "@/lib/tenancy/flag";
import { authorizeContext, contextCookie, recordContextSwitch } from "@/lib/tenancy/select";

export async function chooseContext(formData: FormData) {
  if (!multiTenantEnabled()) redirect("/");
  const session = await getSession();
  if (!session) redirect("/login");
  const context = await authorizeContext(session.uid, String(formData.get("campusId") ?? ""));
  if (!context) redirect("/select-context?error=denied");
  await recordContextSwitch(session.uid, context);
  const cookie = await contextCookie(session.uid, context);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
  redirect("/");
}
