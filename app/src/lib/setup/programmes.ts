import { Prisma, type LevelTerm } from "@prisma/client";
import { prisma } from "@/lib/db";
import { EARLY_YEARS } from "@/lib/academic/early-years-grades";
import { programmeCatalog } from "@/lib/academic/programme-catalog";
import { programmeDefaults } from "@/lib/academic/programme-defaults";
import { programmeRangeConflict } from "@/lib/academic/programme-availability";
import { lockAcademicSetup } from "@/lib/academic/setup-lock";
import { SetupError, type SetupActor } from "./errors";

type Range = { gradeFrom: number; gradeTo: number };

export const MIN_LEVEL = EARLY_YEARS[0].level;
/** Year 13 is the last school year; wider programme ranges do not create further levels. */
export const MAX_LEVEL = 13;

const serializable = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };
const inactiveCurriculum = "Activate the curriculum in Curricula & Grading before enabling this programme.";

const defaultName = (level: number) => EARLY_YEARS.find((group) => group.level === level)?.name ?? `Grade ${level}`;

/** How a programme shows a level: "Year 7" or "Grade 7", unless the school has given the level its own name. */
export function levelLabel(term: LevelTerm, level: number, name: string = defaultName(level)) {
  return level > 0 && name === `Grade ${level}` ? `${term === "YEAR" ? "Year" : "Grade"} ${level}` : name;
}

async function createLevels(tx: Prisma.TransactionClient, campusIds: string[], levels: number[]) {
  await tx.grade.createMany({
    data: campusIds.flatMap((campusId) => levels.map((level) => ({ campusId, level, name: defaultName(level) }))),
    skipDuplicates: true,
  });
}

/** The school's single campus is its first active one. */
const firstCampus = (tx: Prisma.TransactionClient, schoolId: string) =>
  tx.campus.findFirst({
    where: { schoolId, active: true },
    select: { id: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

async function createProgrammeLevels(
  tx: Prisma.TransactionClient,
  schoolId: string,
  curriculumCode: string,
  range: Range,
  allLevels: boolean,
) {
  if (curriculumCode === "EARLY_YEARS") {
    const campuses = await tx.campus.findMany({ where: { schoolId, active: true }, select: { id: true } });
    await createLevels(
      tx,
      campuses.map((campus) => campus.id),
      EARLY_YEARS.map((group) => group.level),
    );
  } else if (allLevels) {
    const campus = await firstCampus(tx, schoolId);
    const from = Math.max(MIN_LEVEL, range.gradeFrom);
    const to = Math.min(MAX_LEVEL, range.gradeTo);
    if (campus && from <= to)
      await createLevels(
        tx,
        [campus.id],
        Array.from({ length: to - from + 1 }, (_, i) => from + i),
      );
  }
}

export type NewProgramme = {
  curriculumCode: string;
  programmeCode: string;
  name: string;
  shortName: string;
  active?: boolean;
  range?: Range | null;
  levelTerm?: LevelTerm;
  /** Also create any level in the range that the school does not have yet. */
  createLevels?: boolean;
};

export async function createProgramme(actor: SetupActor, input: NewProgramme) {
  const group = programmeCatalog.find((item) => item.code === input.curriculumCode);
  if (!group?.programmes.some((item) => item.code === input.programmeCode))
    throw new SetupError("Programme not found.", 404);
  const defaults = programmeDefaults(input.curriculumCode, input.programmeCode);
  const range = input.range ?? { gradeFrom: defaults.gradeFrom, gradeTo: defaults.gradeTo };
  return prisma.$transaction(async (tx) => {
    const curriculum = await tx.curriculum.upsert({
      where: { schoolId_code: { schoolId: actor.schoolId, code: group.code } },
      create: { schoolId: actor.schoolId, code: group.code, name: group.name },
      update: {},
    });
    if (!curriculum.active) throw new SetupError(inactiveCurriculum, 409);
    const exists = await tx.programme.findUnique({
      where: { curriculumId_code: { curriculumId: curriculum.id, code: input.programmeCode } },
    });
    if (exists) throw new SetupError("This programme already exists. Refresh the page to edit it.", 409);
    const programme = await tx.programme.create({
      data: {
        curriculumId: curriculum.id,
        code: input.programmeCode,
        name: input.name,
        shortName: input.shortName,
        active: input.active,
        levelTerm: input.levelTerm ?? defaults.levelTerm,
        ...range,
      },
    });
    if (programme.active)
      await createProgrammeLevels(tx, actor.schoolId, group.code, range, input.createLevels ?? false);
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "create",
        entity: "programmeSettings",
        entityId: programme.id,
        afterJson: {
          curriculumCode: group.code,
          code: programme.code,
          name: programme.name,
          shortName: programme.shortName,
          active: programme.active,
          levelTerm: programme.levelTerm,
          ...range,
        },
      },
    });
    return programme;
  });
}

export type ProgrammeChanges = {
  name?: string;
  shortName?: string;
  active: boolean;
  range?: Range | null;
  levelTerm?: LevelTerm;
  correctionReason: string | null;
  createLevels?: boolean;
};

const audited = (programme: {
  name: string;
  shortName: string | null;
  active: boolean;
  levelTerm: LevelTerm;
  gradeFrom: number;
  gradeTo: number;
}) => ({
  name: programme.name,
  shortName: programme.shortName,
  active: programme.active,
  levelTerm: programme.levelTerm,
  gradeFrom: programme.gradeFrom,
  gradeTo: programme.gradeTo,
});

export async function updateProgramme(actor: SetupActor, id: string, changes: ProgrammeChanges) {
  const { name, shortName, active, range, levelTerm, correctionReason } = changes;
  return prisma.$transaction(async (tx) => {
    await lockAcademicSetup(tx, actor.schoolId);
    await tx.$queryRaw`SELECT "id" FROM "Programme" WHERE "id" = ${id} FOR UPDATE`;
    const programme = await tx.programme.findFirst({
      where: { id, curriculum: { schoolId: actor.schoolId } },
      include: { curriculum: true },
    });
    if (!programme) throw new SetupError("Programme not found.", 404);
    if (active && !programme.active && !programme.curriculum.active) throw new SetupError(inactiveCurriculum, 409);
    const changed = range && (range.gradeFrom !== programme.gradeFrom || range.gradeTo !== programme.gradeTo);
    const started =
      changed &&
      (await tx.academicYear.findFirst({
        where: { schoolId: actor.schoolId, startedAt: { not: null } },
        select: { id: true },
      }));
    if (started && !correctionReason)
      throw new SetupError(
        "A started year locks programme ranges. Confirm a correction and give a reason of 10–500 characters.",
        409,
      );
    if (changed) {
      const campuses = await tx.campus.findMany({ where: { schoolId: actor.schoolId }, select: { id: true } });
      for (const campus of campuses) {
        if (await programmeRangeConflict(tx, campus.id, id, range))
          throw new SetupError(
            "The range cannot exclude grades linked to this programme's classes, mappings, sections or enrollments.",
            409,
          );
      }
    }
    const updated = await tx.programme.update({
      where: { id },
      data: { name, shortName, active, levelTerm, ...(range ?? {}) },
    });
    if (active)
      await createProgrammeLevels(
        tx,
        actor.schoolId,
        programme.curriculum.code,
        updated,
        changes.createLevels ?? false,
      );
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "update",
        entity: "programmeSettings",
        entityId: id,
        beforeJson: audited(programme),
        afterJson: { ...audited(updated), ...(started ? { correctionReason } : {}) },
      },
    });
    return updated;
  }, serializable);
}

export async function setCurriculumActive(actor: SetupActor, code: string, active: boolean) {
  await prisma.$transaction(async (tx) => {
    await lockAcademicSetup(tx, actor.schoolId);
    const curriculum = await tx.curriculum.findUnique({
      where: { schoolId_code: { schoolId: actor.schoolId, code } },
    });
    if (!curriculum) throw new SetupError("Curriculum not found.", 404);
    await tx.curriculum.update({ where: { id: curriculum.id }, data: { active } });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "update",
        entity: "curriculum",
        entityId: curriculum.id,
        beforeJson: { active: curriculum.active },
        afterJson: { active },
      },
    });
  });
}

/** Renames a level (for example Kindergarten to Reception), creating it if needed. */
export async function saveLevel(actor: SetupActor, level: number, name: string) {
  return prisma.$transaction(async (tx) => {
    await lockAcademicSetup(tx, actor.schoolId);
    const campus = await firstCampus(tx, actor.schoolId);
    if (!campus) throw new SetupError("The school has no active campus.", 409);
    const where = { campusId_level: { campusId: campus.id, level } };
    const before = await tx.grade.findUnique({ where });
    const grade = await tx.grade.upsert({ where, create: { campusId: campus.id, level, name }, update: { name } });
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        campusId: campus.id,
        action: before ? "update" : "create",
        entity: "grade",
        entityId: grade.id,
        beforeJson: before ? { name: before.name } : undefined,
        afterJson: { level, name },
      },
    });
    return grade;
  }, serializable);
}

/** Every catalogue programme and any the school added itself, with the levels each one covers. */
export async function listProgrammes(schoolId: string) {
  const [curricula, campus] = await Promise.all([
    prisma.curriculum.findMany({
      where: { schoolId },
      include: { programmes: { orderBy: { name: "asc" } } },
      orderBy: { name: "asc" },
    }),
    firstCampus(prisma, schoolId),
  ]);
  const grades = campus ? await prisma.grade.findMany({ where: { campusId: campus.id } }) : [];
  const byLevel = new Map(grades.map((grade) => [grade.level, grade]));
  const groups = [
    ...programmeCatalog,
    ...curricula
      .filter((curriculum) => !programmeCatalog.some((group) => group.code === curriculum.code))
      .map((curriculum) => ({ code: curriculum.code, name: curriculum.name, programmes: [] })),
  ];

  return groups.map((group) => {
    const curriculum = curricula.find((item) => item.code === group.code);
    const own = curriculum?.programmes ?? [];
    const codes = [...new Set([...group.programmes.map((item) => item.code), ...own.map((item) => item.code)])];
    return {
      code: group.code,
      name: curriculum?.name ?? group.name,
      active: curriculum?.active ?? true,
      programmes: codes.map((code) => {
        const saved = own.find((item) => item.code === code);
        const template = group.programmes.find((item) => item.code === code);
        const values = saved ?? programmeDefaults(group.code, code);
        const from = Math.max(MIN_LEVEL, values.gradeFrom);
        const to = Math.min(MAX_LEVEL, values.gradeTo);
        return {
          id: saved?.id ?? null,
          code,
          name: saved?.name ?? template?.name ?? code,
          shortName: saved?.shortName ?? template?.shortName ?? code,
          offered: !!saved?.active && !!curriculum?.active,
          gradeFrom: values.gradeFrom,
          gradeTo: values.gradeTo,
          levelTerm: values.levelTerm,
          levels: Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => {
            const level = from + i;
            const grade = byLevel.get(level);
            return { level, label: levelLabel(values.levelTerm, level, grade?.name), exists: !!grade };
          }),
        };
      }),
    };
  });
}
