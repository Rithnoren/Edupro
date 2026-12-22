"use server";

import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { multiTenantEnabled } from "@/lib/tenancy/flag";
import { contextCookie, userContexts } from "@/lib/tenancy/select";
import {
  REMEMBERED_SESSION_MAX_AGE_SECONDS,
  SESSION_COOKIE,
  sessionCookieOptions,
  signSession,
} from "@/lib/auth/session";

const attempts = new Map<string, { count: number; reset: number }>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const DUMMY_HASH = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8.zJrCZ6e4dQmGv4Z6h7n7yUo9f6hK";

function limited(key: string) {
  const now = Date.now();
  const e = attempts.get(key);
  if (!e || e.reset < now) return false;
  return e.count >= MAX_ATTEMPTS;
}
function fail(key: string) {
  const now = Date.now();
  const e = attempts.get(key);
  if (!e || e.reset < now) attempts.set(key, { count: 1, reset: now + WINDOW_MS });
  else e.count++;
}

const schema = z.object({ email: z.string().email(), password: z.string().min(1) });

export async function loginAction(formData: FormData) {
  const parsed = schema.safeParse({
    email: String(formData.get("email") ?? "")
      .trim()
      .toLowerCase(),
    password: String(formData.get("password") ?? ""),
  });
  const next = String(formData.get("next") ?? "");
  const schoolId = String(formData.get("schoolId") ?? "");
  const maxAge = formData.get("rememberMe") === "on" ? REMEMBERED_SESSION_MAX_AGE_SECONDS : undefined;
  const failUrl = (error: string) => {
    const params = new URLSearchParams({ error });
    if (schoolId) params.set("school", schoolId);
    if (next) params.set("next", next);
    return `/login?${params}`;
  };
  // Multi-tenant sign-in uses the account's own school without a public school list.
  if (!parsed.success || (!schoolId && !multiTenantEnabled())) redirect(failUrl("invalid"));
  const { email, password } = parsed.data;

  const ip = (await headers()).get("x-forwarded-for") ?? "local";
  const key = `${ip}|${email}`;
  if (limited(key)) redirect(failUrl("locked"));

  const user = await prisma.user.findUnique({
    where: { email },
    include: { teacher: true, student: true, parent: true },
  });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (
    !user ||
    !ok ||
    !user.active ||
    (user.role === "STUDENT" && user.student?.archivedAt) ||
    (schoolId && user.schoolId !== schoolId)
  ) {
    fail(key);
    redirect(failUrl("invalid"));
  }
  attempts.delete(key);

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const token = await signSession(
    {
      uid: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      schoolId: user.schoolId,
      campusId: user.campusId,
      profileId: user.teacher?.id ?? user.student?.id ?? user.parent?.id ?? null,
    },
    maxAge,
  );
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(maxAge));
  if (multiTenantEnabled()) {
    // A single campus needs no choice; remember it so middleware's coarse role check matches.
    const { available } = await userContexts(user.id);
    if (available.length === 1) {
      const context = await contextCookie(user.id, available[0]);
      (await cookies()).set(context.name, context.value, context.options);
    }
  }
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}
