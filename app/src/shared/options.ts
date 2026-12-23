/* eslint-disable @typescript-eslint/no-explicit-any */
import { prisma } from "@/lib/db";
import { campusWhere, roleWhere, type Ctx } from "@/lib/auth/context";
import { type Opt } from "./types";
import { cl } from "./helpers";

export const classOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.class.findMany({
      where: { ...campusWhere(ctx), ...roleWhere("classes", ctx) } as any,
      include: { campus: true },
      orderBy: [{ gradeId: "asc" }, { name: "asc" }],
    })
  ).map((c) => ({ value: c.id, label: c.name + cl(ctx, c) }));

export const lessonOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.lesson.findMany({
      where: { ...campusWhere(ctx), ...roleWhere("lessons", ctx) } as any,
      include: { class: true, subject: true, campus: true },
      orderBy: { name: "asc" },
    })
  ).map((l) => ({
    value: l.id,
    label: `${l.name} - ${l.class.name} (${l.day.slice(0, 3)} ${l.startTime})${cl(ctx, l)}`,
  }));

export const studentOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.student.findMany({
      where: { ...campusWhere(ctx), ...roleWhere("students", ctx), archivedAt: null } as any,
      include: { user: true, class: true, campus: true },
      orderBy: { code: "asc" },
    })
  ).map((s) => ({ value: s.id, label: `${s.code} ${s.user.name} - ${s.class.name}${cl(ctx, s)}` }));

export const teacherOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.teacher.findMany({
      where: {
        user: { schoolId: ctx.schoolId },
        OR: [
          { campusId: { in: ctx.activeCampusId ? [ctx.activeCampusId] : ctx.allowedCampusIds } },
          {
            user: {
              campusAssignments: {
                some: { campusId: { in: ctx.activeCampusId ? [ctx.activeCampusId] : ctx.allowedCampusIds } },
              },
            },
          },
        ],
      },
      include: { user: true, campus: true },
      orderBy: { code: "asc" },
    })
  ).map((t) => ({ value: t.id, label: `${t.user.name}${cl(ctx, t)}` }));

export const parentOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.parent.findMany({
      where: {
        user: { schoolId: ctx.schoolId },
        ...(ctx.role === "SUPER_ADMIN"
          ? {}
          : {
              OR: [
                { campusId: { in: ctx.allowedCampusIds } },
                { guardianLinks: { some: { student: { campusId: { in: ctx.allowedCampusIds } } } } },
              ],
            }),
      },
      include: { user: true, campus: true },
      orderBy: { user: { name: "asc" } },
    })
  ).map((p) => ({ value: p.id, label: p.user.name + cl(ctx, p) }));

export const subjectOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.subject.findMany({
      where: campusWhere(ctx),
      include: { campus: true, programme: true },
      orderBy: [{ name: "asc" }, { programmeId: "asc" }],
    })
  ).map((s) => ({
    // The same name can exist in several programmes.
    value: s.id,
    label: `${s.name}${s.programme ? ` (${s.programme.shortName ?? s.programme.code})` : ""}${s.active ? "" : " (inactive)"}${cl(ctx, s)}`,
  }));

export const gradeOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.grade.findMany({
      where: campusWhere(ctx),
      include: { campus: true },
      orderBy: [{ campusId: "asc" }, { level: "asc" }],
    })
  ).map((g) => ({ value: g.id, label: g.name + cl(ctx, g) }));

export const programmeOptions = async (ctx: Ctx, currentValue?: string): Promise<Opt[]> => {
  const programmes = await prisma.programme.findMany({
    where: { curriculum: { schoolId: ctx.schoolId } },
    include: { curriculum: true },
    orderBy: [{ curriculumId: "asc" }, { gradeFrom: "asc" }],
  });
  return programmes
    .filter((p) => p.id === currentValue || (p.curriculum.active && p.active))
    .map((p) => ({
      value: p.id,
      label: `${p.curriculum.name} - ${p.name}${p.shortName ? ` (${p.shortName})` : ""}${p.id === currentValue && (!p.curriculum.active || !p.active) ? " (inactive)" : ""}`,
    }));
};

export const examOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.exam.findMany({
      where: { ...campusWhere(ctx), ...roleWhere("exams", ctx) } as any,
      include: { lesson: { include: { class: true } } },
      orderBy: { startTime: "desc" },
    })
  ).map((e) => ({ value: e.id, label: `${e.title} - ${e.lesson.class.name}` }));

export const assignmentOptions = async (ctx: Ctx): Promise<Opt[]> =>
  (
    await prisma.assignment.findMany({
      where: { ...campusWhere(ctx), ...roleWhere("assignments", ctx) } as any,
      include: { lesson: { include: { class: true } } },
      orderBy: { dueDate: "desc" },
    })
  ).map((a) => ({ value: a.id, label: `${a.title} - ${a.lesson.class.name}` }));
