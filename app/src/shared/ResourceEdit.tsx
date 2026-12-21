/* eslint-disable @typescript-eslint/no-explicit-any */
import { notFound } from "next/navigation";
import { getCtx, scoped } from "@/lib/auth/context";
import ResourceForm from "./ResourceForm";
import { saveAction } from "./actions";
import { db, type Resource } from "./types";
import { canWrite } from "@/lib/auth/permissions";

export default async function ResourceEdit({
  res,
  params,
  searchParams,
}: {
  res: Resource;
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { id } = await params;
  const { error } = await searchParams;
  const ctx = await getCtx();
  if (!canWrite(ctx.role, res.key)) notFound();
  const row: any = await db(res.model).findFirst({ where: scoped(ctx, res.key, { id }), include: res.include });
  if (!row) notFound();
  if (res.key === "users" && ctx.role !== "SUPER_ADMIN" && ["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(row.role)) notFound();
  if (res.key === "students" && row.archivedAt) notFound();
  return (
    <ResourceForm res={res} ctx={ctx} action={saveAction.bind(null, res.key, id)} values={res.initial(row)} error={error} editing />
  );
}
