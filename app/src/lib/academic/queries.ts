import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { resolveCurrentYear } from "./calendar";
import { effectiveOffering } from "./campus-offering";
import type { Ctx } from "@/lib/auth/context";
import { AcademicError, yearEndCutoff } from "./commands";
import { teacherHomerooms, teacherStudents } from "@/lib/auth/academic-scope";

function sectionScope(ctx: Ctx): Prisma.SubjectSectionWhereInput {
  const now = new Date();
  const active = { joinedAt: { lte: now }, OR: [{ leftAt: null }, { leftAt: { gt: now } }] };
  const base: Prisma.SubjectSectionWhereInput = {
    campus: { schoolId: ctx.schoolId },
    campusId: { in: ctx.allowedCampusIds },
  };
  if (ctx.role === "SUPER_ADMIN" || ctx.role === "CAMPUS_ADMIN") return base;
  if (!ctx.profileId) throw new AcademicError("Profile is unavailable.", 403);
  const currentYear = { academicYear: { endDate: { gt: yearEndCutoff(now) } } };
  if (ctx.role === "TEACHER")
    return {
      AND: [
        base,
        currentYear,
        {
          teachers: {
            some: {
              teacherId: ctx.profileId,
              startDate: { lte: now },
              OR: [{ endDate: null }, { endDate: { gt: now } }],
            },
          },
        },
      ],
    };
  if (ctx.role === "STUDENT")
    return {
      AND: [
        base,
        currentYear,
        {
          enrollments: {
            some: {
              ...active,
              studentId: ctx.profileId,
              student: { archivedAt: null },
            },
          },
        },
      ],
    };
  if (ctx.role === "PARENT")
    return {
      AND: [
        base,
        currentYear,
        {
          enrollments: {
            some: {
              ...active,
              student: { guardians: { some: { parentId: ctx.profileId } }, archivedAt: null },
            },
          },
        },
      ],
    };
  throw new AcademicError("You cannot access academic sections.", 403);
}

export async function listSections(ctx: Ctx) {
  return prisma.subjectSection.findMany({
    where: sectionScope(ctx),
    select: {
      id: true,
      name: true,
      campusId: true,
      academicYearId: true,
      programmeId: true,
      subjectId: true,
      subject: { select: { name: true } },
      programme: { select: { name: true, code: true } },
      grades: { select: { grade: { select: { id: true, name: true, level: true } } } },
      academicYear: { select: { name: true, startDate: true, endDate: true } },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function getSection(ctx: Ctx, sectionId: string) {
  const privileged = ["SUPER_ADMIN", "CAMPUS_ADMIN", "TEACHER"].includes(ctx.role);
  const section = await prisma.subjectSection.findFirst({
    where: { AND: [sectionScope(ctx), { id: sectionId }] },
    select: {
      id: true,
      name: true,
      campusId: true,
      academicYearId: true,
      programmeId: true,
      subjectId: true,
      grades: { select: { grade: { select: { id: true, name: true, level: true } } } },
      units: { select: { id: true, title: true } },
      lessons: { select: { id: true, unitId: true, title: true, startsAt: true, endsAt: true } },
      tasks: {
        where: privileged ? {} : { published: true },
        select: {
          id: true,
          unitId: true,
          teachingLessonId: true,
          academicTermId: true,
          title: true,
          type: true,
          maxScore: true,
          dueAt: true,
          published: true,
        },
      },
      timetableSlots: { select: { id: true, day: true, startTime: true, endTime: true } },
    },
  });
  if (!section) throw new AcademicError("Section not found.", 404);
  if (!privileged) return section;
  const [enrollments, teachers, submissions, attendance] = await Promise.all([
    prisma.sectionEnrollment.findMany({
      where: { sectionId: section.id },
      select: {
        id: true,
        studentId: true,
        joinedAt: true,
        leftAt: true,
        student: { select: { code: true, user: { select: { name: true } } } },
      },
    }),
    prisma.sectionTeacher.findMany({
      where: { sectionId: section.id },
      select: {
        id: true,
        teacherId: true,
        startDate: true,
        endDate: true,
        teacher: { select: { code: true, user: { select: { name: true } } } },
      },
    }),
    prisma.taskSubmission.findMany({
      where: { task: { sectionId: section.id } },
      select: {
        id: true,
        taskId: true,
        studentId: true,
        status: true,
        content: true,
        score: true,
        gradeLabel: true,
        comment: true,
        gradeSnapshot: true,
        submittedAt: true,
      },
    }),
    prisma.sectionAttendance.findMany({
      where: { sectionId: section.id },
      select: {
        id: true,
        studentId: true,
        teachingLessonId: true,
        date: true,
        period: true,
        status: true,
        note: true,
        recordedById: true,
      },
    }),
  ]);
  return { ...section, enrollments, teachers, submissions, attendance };
}

async function authorizeStudent(ctx: Ctx, studentId: string) {
  if (ctx.role === "STUDENT" && ctx.profileId !== studentId) throw new AcademicError("Student not found.", 404);
  const student = await prisma.student.findFirst({
    where: {
      id: studentId,
      user: { schoolId: ctx.schoolId },
      ...(ctx.role === "PARENT" ? { guardians: { some: { parentId: ctx.profileId ?? "__none__" } } } : {}),
      ...(ctx.role === "TEACHER" ? { AND: [teacherStudents(ctx.profileId ?? "__none__")], archivedAt: null } : {}),
      ...(["SUPER_ADMIN", "CAMPUS_ADMIN", "TEACHER"].includes(ctx.role)
        ? { campusId: { in: ctx.allowedCampusIds } }
        : {}),
    },
    select: { id: true },
  });
  if (!student || !["SUPER_ADMIN", "CAMPUS_ADMIN", "TEACHER", "STUDENT", "PARENT"].includes(ctx.role)) {
    throw new AcademicError("Student not found.", 404);
  }
  return student;
}

function teacherStudentSection(ctx: Ctx, studentId: string): Prisma.SubjectSectionWhereInput {
  const now = new Date();
  return {
    AND: [
      sectionScope(ctx),
      {
        enrollments: {
          some: {
            studentId,
            joinedAt: { lte: now },
            OR: [{ leftAt: null }, { leftAt: { gt: now } }],
          },
        },
      },
    ],
  };
}

export async function getStudentGuardians(ctx: Ctx, studentId: string) {
  if (ctx.role !== "SUPER_ADMIN" && ctx.role !== "CAMPUS_ADMIN") {
    throw new AcademicError("Administrator access required.", 403);
  }
  const student = await authorizeStudent(ctx, studentId);
  return prisma.studentGuardian.findMany({
    where: { studentId: student.id, schoolId: ctx.schoolId },
    select: {
      parentId: true,
      createdAt: true,
      parent: { select: { campusId: true, user: { select: { name: true } } } },
    },
    orderBy: [{ createdAt: "asc" }, { parentId: "asc" }],
  });
}

export async function getStudentYears(ctx: Ctx, studentId: string) {
  const student = await authorizeStudent(ctx, studentId);
  const now = new Date();
  return prisma.studentYearEnrollment.findMany({
    where: {
      studentId: student.id,
      campus: { schoolId: ctx.schoolId },
      ...(["SUPER_ADMIN", "CAMPUS_ADMIN", "TEACHER"].includes(ctx.role)
        ? { campusId: { in: ctx.allowedCampusIds } }
        : {}),
      ...(ctx.role === "TEACHER"
        ? {
            startDate: { lte: now },
            OR: [{ endDate: null }, { endDate: { gt: now } }],
            academicYear: { endDate: { gt: yearEndCutoff(now) } },
            AND: [
              {
                OR: [
                  { homeroom: teacherHomerooms(ctx.profileId ?? "__none__") },
                  { academicYear: { subjectSections: { some: teacherStudentSection(ctx, studentId) } } },
                ],
              },
            ],
          }
        : {}),
    },
    include: {
      academicYear: { select: { name: true, startDate: true, endDate: true } },
      programme: { select: { code: true, name: true } },
      grade: { select: { name: true, level: true } },
      homeroom: { select: { name: true } },
    },
    orderBy: { startDate: "desc" },
  });
}

export async function getStudentSubmissions(ctx: Ctx, studentId: string) {
  const student = await authorizeStudent(ctx, studentId);
  const staff = ctx.role === "SUPER_ADMIN" || ctx.role === "CAMPUS_ADMIN";
  return prisma.taskSubmission.findMany({
    where: {
      studentId: student.id,
      task: {
        published: true,
        section:
          ctx.role === "TEACHER"
            ? teacherStudentSection(ctx, studentId)
            : { campus: { schoolId: ctx.schoolId }, ...(staff ? { campusId: { in: ctx.allowedCampusIds } } : {}) },
      },
    },
    select: {
      id: true,
      taskId: true,
      status: true,
      content: true,
      score: true,
      gradeLabel: true,
      gradeSnapshot: true,
      comment: true,
      submittedAt: true,
      task: { select: { title: true, type: true, sectionId: true, dueAt: true } },
    },
    orderBy: { submittedAt: "desc" },
  });
}

export async function getStudentAttendance(ctx: Ctx, studentId: string) {
  const student = await authorizeStudent(ctx, studentId);
  const staff = ctx.role === "SUPER_ADMIN" || ctx.role === "CAMPUS_ADMIN";
  return prisma.sectionAttendance.findMany({
    where: {
      studentId: student.id,
      section:
        ctx.role === "TEACHER"
          ? teacherStudentSection(ctx, studentId)
          : { campus: { schoolId: ctx.schoolId }, ...(staff ? { campusId: { in: ctx.allowedCampusIds } } : {}) },
    },
    select: { id: true, sectionId: true, teachingLessonId: true, date: true, period: true, status: true },
    orderBy: { date: "desc" },
  });
}

export async function getStudentSections(ctx: Ctx, studentId: string) {
  const student = await authorizeStudent(ctx, studentId);
  const staff = ctx.role === "SUPER_ADMIN" || ctx.role === "CAMPUS_ADMIN";
  return prisma.sectionEnrollment.findMany({
    where: {
      studentId: student.id,
      ...(ctx.role === "TEACHER"
        ? { joinedAt: { lte: new Date() }, OR: [{ leftAt: null }, { leftAt: { gt: new Date() } }] }
        : {}),
      section:
        ctx.role === "TEACHER"
          ? teacherStudentSection(ctx, studentId)
          : { campus: { schoolId: ctx.schoolId }, ...(staff ? { campusId: { in: ctx.allowedCampusIds } } : {}) },
    },
    select: {
      id: true,
      joinedAt: true,
      leftAt: true,
      section: {
        select: {
          id: true,
          name: true,
          campusId: true,
          academicYearId: true,
          subject: { select: { name: true } },
          programme: { select: { name: true, code: true } },
        },
      },
    },
    orderBy: { joinedAt: "desc" },
  });
}

export async function getCatalog(ctx: Ctx) {
  if (ctx.role !== "SUPER_ADMIN" && ctx.role !== "CAMPUS_ADMIN") {
    throw new AcademicError("Administrator access required.", 403);
  }
  const campuses = { in: ctx.allowedCampusIds };
  const [
    campusList,
    years,
    programmes,
    programmeGrades,
    grades,
    homerooms,
    subjects,
    students,
    teachers,
    guardians,
    offeringRows,
  ] = await Promise.all([
    prisma.campus.findMany({
      where: { id: campuses, schoolId: ctx.schoolId, active: true },
      select: { id: true, name: true },
    }),
    prisma.academicYear.findMany({
      where: { schoolId: ctx.schoolId, campusId: null },
      select: {
        id: true,
        campusId: true,
        programmeId: true,
        name: true,
        startDate: true,
        endDate: true,
        current: true,
        terms: { select: { id: true, name: true, startDate: true, endDate: true } },
      },
    }),
    prisma.programme.findMany({
      where: { curriculum: { schoolId: ctx.schoolId } },
      select: {
        id: true,
        name: true,
        shortName: true,
        code: true,
        gradeFrom: true,
        gradeTo: true,
        active: true,
        curriculum: { select: { active: true } },
      },
    }),
    prisma.programmeGrade.findMany({
      where: { campusId: campuses, programme: { curriculum: { schoolId: ctx.schoolId } } },
      select: { programmeId: true, campusId: true, gradeId: true },
    }),
    prisma.grade.findMany({
      where: { campusId: campuses, campus: { schoolId: ctx.schoolId, active: true } },
      select: { id: true, campusId: true, level: true, name: true },
    }),
    prisma.class.findMany({
      where: { campusId: campuses, campus: { schoolId: ctx.schoolId, active: true } },
      select: { id: true, campusId: true, gradeId: true, programmeId: true, name: true },
    }),
    prisma.subject.findMany({
      where: { campusId: campuses, campus: { schoolId: ctx.schoolId, active: true }, active: true },
      select: { id: true, campusId: true, programmeId: true, name: true, kind: true, levels: true },
    }),
    prisma.student.findMany({
      where: {
        campusId: campuses,
        campus: { schoolId: ctx.schoolId, active: true },
        user: { schoolId: ctx.schoolId },
        archivedAt: null,
      },
      select: { id: true, campusId: true, code: true, user: { select: { name: true } } },
    }),
    prisma.teacher.findMany({
      where: {
        user: {
          schoolId: ctx.schoolId,
          active: true,
          OR: [{ campusId: campuses }, { campusAssignments: { some: { campusId: campuses } } }],
        },
      },
      select: { id: true, campusId: true, code: true, user: { select: { name: true } } },
    }),
    prisma.parent.findMany({
      where: {
        user: { schoolId: ctx.schoolId },
        ...(ctx.role === "CAMPUS_ADMIN"
          ? { campusId: campuses, guardianLinks: { every: { student: { campusId: campuses } } } }
          : {}),
      },
      select: { id: true, campusId: true, user: { select: { name: true } } },
    }),
    prisma.campusProgramme.findMany({
      where: {
        campusId: campuses,
        programme: { curriculum: { schoolId: ctx.schoolId } },
        academicYear: { schoolId: ctx.schoolId, campusId: null },
      },
      select: {
        campusId: true,
        programmeId: true,
        academicYearId: true,
        active: true,
        gradeFrom: true,
        gradeTo: true,
        schoolActive: true,
        schoolGradeFrom: true,
        schoolGradeTo: true,
        historicalEstimate: true,
        locked: true,
        academicYear: { select: { endDate: true, offeringsLocked: true } },
      },
    }),
  ]);
  const offerings = new Map(
    offeringRows.map((row) => [JSON.stringify([row.campusId, row.programmeId, row.academicYearId]), row]),
  );
  const campusOfferings = offeringRows.map((row) => ({
    campusId: row.campusId,
    programmeId: row.programmeId,
    academicYearId: row.academicYearId,
    historicalEstimate: row.historicalEstimate,
    locked: row.locked || row.academicYear.offeringsLocked || row.academicYear.endDate <= yearEndCutoff(),
    ...effectiveOffering({ active: row.schoolActive, gradeFrom: row.schoolGradeFrom, gradeTo: row.schoolGradeTo }, row),
  }));
  const currentOfferings = campusList.flatMap((campus) =>
    programmes.map((programme) => {
      const year = resolveCurrentYear(years, programme.id);
      const row = year && offerings.get(JSON.stringify([campus.id, programme.id, year.id]));
      const school = row
        ? { active: row.schoolActive, gradeFrom: row.schoolGradeFrom, gradeTo: row.schoolGradeTo }
        : { ...programme, active: !year && programme.active && programme.curriculum.active };
      return { campusId: campus.id, programmeId: programme.id, ...effectiveOffering(school, row) };
    }),
  );
  const campusProgrammes = currentOfferings
    .filter((offering) => offering.offered)
    .map(({ campusId, programmeId, gradeFrom, gradeTo, source }) => ({
      campusId,
      programmeId,
      gradeFrom,
      gradeTo,
      source,
    }));
  const available = new Set(
    campusProgrammes.map(({ campusId, programmeId }) => JSON.stringify([campusId, programmeId])),
  );
  const visibleProgrammes = programmes.filter((programme) =>
    campusList.some((campus) => available.has(JSON.stringify([campus.id, programme.id]))),
  );
  const effectiveCurrentYears = campusList.flatMap((campus) =>
    visibleProgrammes
      .filter((programme) => available.has(JSON.stringify([campus.id, programme.id])))
      .map((programme) => ({
        campusId: campus.id,
        programmeId: programme.id,
        academicYearId: resolveCurrentYear(years, programme.id)?.id ?? null,
      })),
  );
  return {
    campuses: campusList.map(({ id, name }) => ({ id, name })),
    years,
    effectiveCurrentYears,
    programmes: visibleProgrammes,
    offeringProgrammes: programmes,
    campusProgrammes,
    campusOfferings,
    programmeGrades,
    grades,
    homerooms,
    subjects,
    students,
    teachers,
    guardians,
  };
}
