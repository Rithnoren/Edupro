"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { campusWhere, getCtx } from "@/lib/auth/context";
import { str, go } from "../shared";

export async function saveTransaction(fd: FormData) {
  const ctx = await getCtx();
  if (ctx.role !== "SUPER_ADMIN" && ctx.role !== "CAMPUS_ADMIN") redirect("/?denied=1");
  const amount = Number(fd.get("amount"));
  const date = new Date(`${str(fd, "date")}T00:00:00Z`);
  const type = str(fd, "type");
  if (!(amount > 0) || Number.isNaN(date.getTime()) || !["INCOME", "EXPENSE"].includes(type) || !str(fd, "category")) return go("/admin/finance", "Enter a valid type, category, amount and date.");
  const campusId = ctx.activeCampusId ?? str(fd, "campusId");
  const campus = await prisma.campus.findFirst({ where: { id: { equals: campusId, in: ctx.allowedCampusIds }, schoolId: ctx.schoolId, active: true } });
  if (!campus) return go("/admin/finance", "Select a campus.");
  await prisma.$transaction(async (tx) => {
    const row = await tx.transaction.create({ data: { campusId: campus.id, type: type as "INCOME" | "EXPENSE", category: str(fd, "category"), amount, date } });
    await tx.auditLog.create({ data: { userId: ctx.uid, schoolId: ctx.schoolId, campusId: campus.id,
      action: "create", entity: "transaction", entityId: row.id,
      afterJson: { type: row.type, amount: row.amount, category: row.category, date: row.date.toISOString() } } });
  });
  return go("/admin/finance");
}

export async function deleteTransaction(id: string) {
  const ctx = await getCtx();
  if (ctx.role !== "SUPER_ADMIN" && ctx.role !== "CAMPUS_ADMIN") redirect("/?denied=1");
  const removed = await prisma.$transaction(async (tx) => {
    const where = { id, ...campusWhere(ctx), campus: { schoolId: ctx.schoolId } };
    const row = await tx.transaction.findFirst({ where });
    if (!row) return false;
    const result = await tx.transaction.deleteMany({ where });
    if (result.count !== 1) throw new Error("Transaction changed during deletion.");
    await tx.auditLog.create({ data: { userId: ctx.uid, schoolId: ctx.schoolId, campusId: row.campusId,
      action: "delete", entity: "transaction", entityId: row.id,
      beforeJson: { type: row.type, amount: row.amount, category: row.category, date: row.date.toISOString() } } });
    return true;
  });
  if (!removed) return go("/admin/finance", "Transaction not found.");
  return go("/admin/finance");
}
