import { getCtx } from "@/lib/auth/context";
import ResourceForm from "./ResourceForm";
import { saveAction } from "./actions";
import type { Resource } from "./types";
import { notFound } from "next/navigation";
import { canWrite } from "@/lib/auth/permissions";

export default async function ResourceNew({
  res,
  searchParams,
}: {
  res: Resource;
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const ctx = await getCtx();
  if (!canWrite(ctx.role, res.key)) notFound();
  return (
    <ResourceForm res={res} ctx={ctx} action={saveAction.bind(null, res.key, null)} values={{}} error={error} editing={false} />
  );
}
