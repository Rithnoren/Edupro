"use server";

import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit, getCtx } from "@/lib/auth/context";
import { prisma } from "@/lib/db";

const profileSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().toLowerCase().email().max(254),
});

export async function saveProfile(fd: FormData) {
  const ctx = await getCtx();
  const parsed = profileSchema.safeParse({ name: fd.get("name"), email: fd.get("email") });
  if (!parsed.success) redirect("/profile?error=Please%20enter%20a%20valid%20name%20and%20email.");

  const user = await prisma.user.findFirstOrThrow({
    where: { id: ctx.uid, active: true },
    select: { email: true, passwordHash: true },
  });
  if (parsed.data.email !== user.email) {
    const password = fd.get("currentPassword");
    if (typeof password !== "string" || !password || !await bcrypt.compare(password, user.passwordHash)) {
      redirect("/profile?error=Enter%20your%20current%20password%20to%20change%20your%20email.");
    }
  }

  try {
    await prisma.user.update({
      where: { id: ctx.uid, active: true },
      data: parsed.data,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      redirect("/profile?error=This%20email%20is%20already%20in%20use.");
    }
    throw error;
  }
  await audit(ctx, "update", "user", ctx.uid);
  revalidatePath("/", "layout");
  redirect("/profile?saved=1");
}
