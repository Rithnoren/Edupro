/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { audit, getCtx, roleWhere, scoped, type Ctx } from "@/lib/auth/context";
import { canWrite } from "@/lib/auth/permissions";
import { RESOURCES, REF_MODEL, db, type Field, type Resource } from "@/shared";

function parse(fields: Field[], fd: FormData, editing: boolean) {
  const v: Record<string, any> = {};
  for (const f of fields) {
    if (f.type === "multiselect") {
      v[f.name] = fd.getAll(f.name).map(String).filter(Boolean);
      continue;
    }
    if (f.type === "checkbox") {
      v[f.name] = fd.get(f.name) === "on";
      continue;
    }
    const raw = String(fd.get(f.name) ?? "").trim();
    if (!raw) {
      if (f.required && !(editing && f.type === "password")) return { error: `${f.label} is required.` };
      v[f.name] = undefined;
      continue;
    }
    switch (f.type) {
      case "number": {
        const n = Number(raw);
        if (!Number.isFinite(n)) return { error: `${f.label} must be a number.` };
        v[f.name] = n;
        break;
      }
      case "date":
      case "datetime": {
        const d = new Date(f.type === "date" ? `${raw}T00:00:00Z` : `${raw}:00Z`);
        if (Number.isNaN(d.getTime())) return { error: `${f.label} is not a valid date.` };
        v[f.name] = d;
        break;
      }
      case "email":
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) return { error: `${f.label} is not a valid email.` };
        v[f.name] = raw;
        break;
      default:
        v[f.name] = raw;
    }
    if (f.min && typeof v[f.name] === "string" && v[f.name].length < f.min) {
      return { error: `${f.label} must be at least ${f.min} characters.` };
    }
  }
  // Creating requires a password for people accounts
  if (!editing && fields.some((f) => f.name === "password") && !v.password) return { error: "Password is required." };
  return { v };
}

async function refCheck(res: Resource, ctx: Ctx, v: Record<string, any>, campusId: string, row?: any) {
  for (const f of res.fields) {
    if (!f.ref || v[f.name] == null || v[f.name] === "") continue;
    const ids: string[] = Array.isArray(v[f.name]) ? v[f.name] : [v[f.name]];
    if (!ids.length) continue;
    const base: any = { id: { in: ids } };
    if (f.ref === "programmes") {
      base.curriculum = { schoolId: ctx.schoolId };
    }
    else if (f.ref === "teachers") {
      base.user = { schoolId: ctx.schoolId };
      base.OR = [{ campusId }, { user: { campusAssignments: { some: { campusId } } } }];
    } else if (f.ref === "parents") {
      base.user = { schoolId: ctx.schoolId };
      if (ctx.role !== "SUPER_ADMIN" && !(res.key === "students" && ids.length === 1 && row?.parentId === ids[0])) {
        base.campusId = { in: ctx.allowedCampusIds };
        base.guardianLinks = { every: { student: { campusId: { in: ctx.allowedCampusIds } } } };
      }
    } else {
      base.campusId = campusId;
      if (f.ref === "students") base.archivedAt = null;
    }
    const n = await db(REF_MODEL[f.ref]).count({ where: { AND: [base, roleWhere(f.ref, ctx)] } });
    if (n !== ids.length) return `${f.label} is invalid.`;
  }
  return null;
}

async function resolveCampus(res: Resource, ctx: Ctx, v: Record<string, any>, fd: FormData) {
  if (res.campusFrom) {
    const f = res.fields.find((x) => x.name === res.campusFrom)!;
    const rec = await db(REF_MODEL[f.ref!]).findFirst({ where: scoped(ctx, f.ref!, { id: v[f.name] }) });
    return rec?.campusId as string | undefined;
  }
  if (ctx.activeCampusId) return ctx.activeCampusId;
  const picked = String(fd.get("campusId") ?? "");
  const c = await prisma.campus.findFirst({ where: { id: { equals: picked, in: ctx.allowedCampusIds }, schoolId: ctx.schoolId, active: true } });
  return c?.id;
}

function message(e: unknown) {
  const err = e as { code?: string; message?: string };
  if (err.code === "P2002") return "A record with the same unique value (email, ID or name) already exists.";
  if (err.code === "P2003" || err.code === "P2014") return "This record is still in use by other data.";
  if (err.code === "P2025") return "Record not found.";
  if (err.message === "Not allowed") return "You are not allowed to do that.";
  if (err.message?.startsWith("You cannot")) return err.message;
  console.error(e);
  return "Something went wrong. Please try again.";
}

async function loadRow(res: Resource, ctx: Ctx, id: string) {
  return db(res.model).findFirst({ where: scoped(ctx, res.key, { id }), include: res.include });
}

async function canChangePerson(ctx: Ctx, res: Resource, row: any) {
  if (ctx.role !== "CAMPUS_ADMIN" || !["users", "teachers", "parents"].includes(res.key)) return true;
  const user = await prisma.user.findFirst({
    where: { id: res.key === "users" ? row.id : row.userId, schoolId: ctx.schoolId },
    select: { campusId: true, campusAssignments: { select: { campusId: true } }, parent: { select: { guardianLinks: { select: { student: { select: { campusId: true } } } } } } },
  });
  if (!user) return false;
  const campuses = [user.campusId, ...user.campusAssignments.map((a) => a.campusId), ...(user.parent?.guardianLinks.map((link) => link.student.campusId) ?? [])];
  return campuses.every((id) => !id || ctx.allowedCampusIds.includes(id));
}

export async function saveAction(key: string, id: string | null, fd: FormData) {
  const ctx = await getCtx();
  const res = RESOURCES[key];
  if (!res || !canWrite(ctx.role, key)) redirect("/?denied=1");
  const base = `/${key}`;
  const back = id ? `${base}/${id}/edit` : `${base}/new`;
  const fail = (m: string) => redirect(`${back}?error=${encodeURIComponent(m)}`);

  const parsed = parse(res.fields, fd, !!id);
  if (parsed.error || !parsed.v) return fail(parsed.error ?? "Invalid input.");
  const v = parsed.v;

  let row: any = null;
  let campusId: string | undefined;
  if (id) {
    row = await loadRow(res, ctx, id);
    if (!row) return fail("Record not found.");
    if (res.key === "students" && row.archivedAt) return fail("Restore the student before editing.");
    if (!await canChangePerson(ctx, res, row)) return fail("A school-wide administrator must edit this cross-campus account.");
    campusId = row.campusId ?? undefined;
    if (res.key === "users") campusId = row.campusId ?? ctx.activeCampusId ?? undefined;
  } else {
    campusId = await resolveCampus(res, ctx, v, fd);
  }
  if (!campusId && !(res.key === "users" && v.role === "SUPER_ADMIN")) return fail("Select a valid campus.");

  const refError = await refCheck(res, ctx, v, campusId ?? "", row);
  if (refError) return fail(refError);
  const vErr = res.validate ? await res.validate(ctx, v, campusId ?? "", row) : null;
  if (vErr) return fail(vErr);

  try {
    if (id) await res.update(ctx, row, v);
    else await res.create(ctx, v, campusId ?? "");
    await audit(ctx, id ? "update" : "create", key, id ?? undefined);
  } catch (e) {
    return fail(message(e));
  }
  redirect(base);
}

export async function deleteAction(key: string, id: string) {
  const ctx = await getCtx();
  const res = RESOURCES[key];
  if (!res || !canWrite(ctx.role, key)) redirect("/?denied=1");
  const row = await loadRow(res, ctx, id);
  if (!row) redirect(`/${key}?error=${encodeURIComponent("Record not found.")}`);
  if (!await canChangePerson(ctx, res, row)) redirect(`/${key}?error=${encodeURIComponent("A school-wide administrator must delete this cross-campus account.")}`);
  try {
    await res.remove(ctx, row);
    await audit(ctx, "delete", key, id);
  } catch (e) {
    redirect(`/${key}?error=${encodeURIComponent(message(e))}`);
  }
  redirect(`/${key}`);
}
