/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { type Ctx } from "@/lib/auth/context";
import { initials } from "@/lib/utils";
import { db, type Field, type Col, type RefKey } from "./types";

export const fmtDate = (d: Date) => d.toISOString().slice(0, 10);
export const fmtDateTime = (d: Date) => d.toISOString().slice(0, 16);
export const show = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");

export const cl = (ctx: Ctx, c: { campus?: { code: string } | null }) => (ctx.activeCampusId || !c.campus ? "" : ` (${c.campus.code})`);

export async function nextCode(model: "teacher" | "student", prefix: string, campusId: string) {
  let n = (await db(model).count({ where: { campusId } })) + 1;
  for (;;) {
    const code = `${prefix}-${String(n).padStart(3, "0")}`;
    if (!(await db(model).findFirst({ where: { campusId, code } }))) return code;
    n++;
  }
}

export function Avatar({ name }: { name: string }) {
  return (
    <span className="size-9 shrink-0 rounded-full bg-lamaSkyLight flex items-center justify-center text-xs font-semibold">
      {initials(name)}
    </span>
  );
}

export function person(row: any, href?: string) {
  const inner = (
    <div className="flex items-center gap-3">
      <Avatar name={row.user.name} />
      <div className="flex flex-col">
        <span className="font-semibold">{row.user.name}</span>
        <span className="text-xs text-gray-500">{row.user.email}</span>
      </div>
    </div>
  );
  return href ? <Link href={href} className="hover:underline">{inner}</Link> : inner;
}

export const personFields = (idLabel: string): Field[] => [
  { name: "name", label: "Full name", type: "text", required: true, half: true },
  { name: "email", label: "Email", type: "email", required: true, half: true },
  { name: "password", label: "Password", type: "password", min: 8, half: true, hint: "Min 8 characters. Leave blank when editing to keep the current one." },
  ...(idLabel ? [{ name: "code", label: idLabel, type: "text" as const, half: true, hint: "Leave blank to auto-generate" }] : []),
  { name: "phone", label: "Phone", type: "text", half: true },
  { name: "address", label: "Address", type: "text", half: true },
];

export const sexField: Field = {
  name: "sex", label: "Sex", type: "select", required: true, half: true,
  options: () => [{ value: "MALE", label: "Male" }, { value: "FEMALE", label: "Female" }, { value: "OTHER", label: "Other / not disclosed" }],
};

export async function newUser(ctx: Ctx, v: any, role: any, campusId: string | null) {
  return prisma.user.create({
    data: {
      email: String(v.email).toLowerCase(),
      name: v.name,
      passwordHash: await bcrypt.hash(v.password, 10),
      role,
      schoolId: ctx.schoolId,
      campusId,
    },
  });
}

export async function patchUser(row: any, v: any, client: Pick<Prisma.TransactionClient, "user"> = prisma) {
  const data: any = { name: v.name, email: String(v.email).toLowerCase() };
  if (v.password) data.passwordHash = await bcrypt.hash(v.password, 10);
  await client.user.update({ where: { id: row.userId ?? row.id }, data });
}

export const personInitial = (row: any) => ({
  name: row.user?.name, email: row.user?.email, code: row.code, phone: row.phone, address: row.address, sex: row.sex,
});


export const opt = <T extends Field>(f: T, ref: RefKey, options: Field["options"]): T => ({ ...f, ref, options });

export const lessonCols = (): Col[] => [
  { label: "Subject", cell: (r) => r.lesson.subject.name },
  { label: "Class", cell: (r) => r.lesson.class.name },
  { label: "Teacher", cell: (r) => r.lesson.teacher.user.name, className: "hidden md:table-cell" },
];
export const lessonInclude = { lesson: { include: { subject: true, class: true, teacher: { include: { user: true } } } } };
