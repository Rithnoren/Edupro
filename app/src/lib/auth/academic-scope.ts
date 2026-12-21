import type { Prisma } from "@prisma/client";
import type { ScopeInput } from "./roles";

export function teacherHomerooms(teacherId: string): Prisma.ClassWhereInput {
  return { OR: [{ supervisorId: teacherId }, { lessons: { some: { teacherId } } }] };
}

export function teacherStudents(teacherId: string, now = new Date()): Prisma.StudentWhereInput {
  const cutoff = new Date(now);
  cutoff.setUTCDate(cutoff.getUTCDate() - 1);
  return { OR: [
    { class: teacherHomerooms(teacherId) },
    { sectionEnrollments: { some: {
      joinedAt: { lte: now }, OR: [{ leftAt: null }, { leftAt: { gt: now } }],
      section: { academicYear: { endDate: { gt: cutoff } }, teachers: { some: {
        teacherId, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gt: now } }],
      } } },
    } } },
  ] };
}

export function audienceClasses({ role, pid }: ScopeInput): Prisma.ClassWhereInput | null {
  if (role === "TEACHER") return teacherHomerooms(pid);
  if (role === "STUDENT") return { students: { some: { id: pid } } };
  if (role === "PARENT") return { students: { some: { guardians: { some: { parentId: pid } } } } };
  return null;
}
