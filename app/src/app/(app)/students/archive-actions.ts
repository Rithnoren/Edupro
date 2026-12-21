"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCtx, scoped } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import { canWrite } from "@/lib/auth/permissions";
import { closeStudentMemberships } from "@/lib/academic/lifecycle";

export async function setStudentArchived(id: string, archived: boolean) {
  const ctx = await getCtx();
  if (!canWrite(ctx.role, "students")) redirect("/?denied=1");
  const student = await prisma.student.findFirst({
    where: scoped(ctx, "students", { id }),
  });
  if (!student) redirect(`/students?error=${encodeURIComponent("Student not found.")}`);
  if (!!student.archivedAt === archived) redirect(`/students?status=${archived ? "archived" : "active"}`);
  if (!archived && student.archivedLoginWasActive === null) {
    redirect(`/students?status=archived&error=${encodeURIComponent("The previous login status is missing; contact an administrator.")}`);
  }
  const restoreLoginActive = student.archivedLoginWasActive === true;
  await prisma.$transaction(async (tx) => {
    const [user] = await tx.$queryRaw<{ active: boolean }[]>`
      SELECT "active" FROM "User" WHERE "id" = ${student.userId} FOR UPDATE
    `;
    if (!user) throw new Error("Student account not found.");
    const updated = await tx.student.updateMany({
      where: { id: student.id, campusId: student.campusId, archivedAt: student.archivedAt },
      data: archived
        ? { archivedAt: new Date(), archivedById: ctx.uid, archivedLoginWasActive: user.active }
        : { archivedAt: null, archivedById: null, archivedLoginWasActive: null },
    });
    if (updated.count !== 1) throw new Error("Student changed during archival; please try again.");
    if (archived) await closeStudentMemberships(tx, student.id, student.campusId, new Date(), "WITHDRAWN");
    await tx.user.update({
      where: { id: student.userId },
      data: { active: archived ? false : restoreLoginActive },
    });
    await tx.auditLog.create({ data: {
      userId: ctx.uid, schoolId: ctx.schoolId, action: archived ? "archive" : "restore", entity: "student",
      entityId: student.id, campusId: student.campusId,
    } });
  });
  revalidatePath("/", "layout");
  redirect(`/students?status=${archived ? "archived" : "active"}`);
}
