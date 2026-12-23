import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { gradingRules, type GradingRules } from "@/lib/academic/grading-scheme";
import { gradingTemplate, hasGradingTemplate } from "@/lib/academic/grading-templates";
import { lockAcademicSetup } from "@/lib/academic/setup-lock";
import { SetupError, type SetupActor } from "./errors";
import { requireOffered, schoolProgramme } from "./subjects";

type Tx = Prisma.TransactionClient;
export type SchemeKey = { programmeId: string; academicYearId: string };

/** The programme and a year it can follow: a school-wide year or its own. */
async function target(tx: Tx, schoolId: string, { programmeId, academicYearId }: SchemeKey) {
  const programme = await schoolProgramme(tx, schoolId, programmeId);
  const year = await tx.academicYear.findFirst({
    where: { id: academicYearId, schoolId, campusId: null, OR: [{ programmeId: null }, { programmeId }] },
    select: { id: true },
  });
  if (!year) throw new SetupError("Academic year not found for this programme.", 404);
  return programme;
}

const hasMarks = (tx: Tx, { programmeId, academicYearId }: SchemeKey) =>
  tx.taskSubmission.findFirst({
    where: { score: { not: null }, task: { section: { programmeId, academicYearId } } },
    select: { id: true },
  });

/**
 * Serializable, so that a mark recorded at the same moment cannot slip past the freeze: marking runs
 * at the same isolation level and one of the two is refused.
 */
function change<T>(actor: SetupActor, work: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(
    async (tx) => {
      await lockAcademicSetup(tx, actor.schoolId);
      return work(tx);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

async function write(tx: Tx, actor: SetupActor, key: SchemeKey, rules: GradingRules) {
  const { programmeId, academicYearId } = key;
  const where = { programmeId_academicYearId: { programmeId, academicYearId } };
  const before = await tx.gradingScheme.findUnique({ where });
  if (await hasMarks(tx, key))
    throw new SetupError(
      "Marks exist for this year, so its grading rules cannot change. Set the rules for another year.",
      409,
    );
  const groupIds = [...new Set(rules.criteria.flatMap((c) => (c.subjectGroupId ? [c.subjectGroupId] : [])))];
  if ((await tx.subjectGroup.count({ where: { programmeId, id: { in: groupIds } } })) !== groupIds.length)
    throw new SetupError("Subject group not found in this programme.", 404);
  const data = { rules, updatedById: actor.uid };
  await tx.gradingScheme.upsert({ where, create: { programmeId, academicYearId, ...data }, update: data });
  await tx.auditLog.create({
    data: {
      userId: actor.uid,
      schoolId: actor.schoolId,
      action: before ? "update" : "create",
      entity: "gradingScheme",
      entityId: programmeId,
      beforeJson: before ? { academicYearId, rules: before.rules } : undefined,
      afterJson: { academicYearId, rules },
    },
  });
  return { created: !before };
}

const existing = (tx: Tx, { programmeId, academicYearId }: SchemeKey) =>
  tx.gradingScheme.findUnique({ where: { programmeId_academicYearId: { programmeId, academicYearId } } });

export function saveScheme(actor: SetupActor, key: SchemeKey, rules: GradingRules) {
  return change(actor, async (tx) => {
    const programme = await target(tx, actor.schoolId, key);
    if (!(await existing(tx, key))) requireOffered(programme);
    return write(tx, actor, key, rules);
  });
}

async function newScheme(tx: Tx, actor: SetupActor, key: SchemeKey) {
  const programme = await target(tx, actor.schoolId, key);
  requireOffered(programme);
  if (await existing(tx, key)) throw new SetupError("This year already has grading rules.", 409);
  return programme;
}

export function applyGradingTemplate(actor: SetupActor, key: SchemeKey) {
  return change(actor, async (tx) => {
    const programme = await newScheme(tx, actor, key);
    const boundaries = await tx.gradeBoundary.findMany({ where: { programmeId: programme.id } });
    const rules = gradingTemplate(programme.curriculum.code, programme.code, boundaries);
    if (!rules) throw new SetupError("There is no template for this programme. Save its rules directly.", 404);
    return write(tx, actor, key, rules);
  });
}

export function copyScheme(actor: SetupActor, key: SchemeKey, fromAcademicYearId: string) {
  return change(actor, async (tx) => {
    await newScheme(tx, actor, key);
    const source = await existing(tx, { programmeId: key.programmeId, academicYearId: fromAcademicYearId });
    if (!source) throw new SetupError("That year has no grading rules to copy.", 404);
    return write(tx, actor, key, gradingRules.parse(source.rules));
  });
}

/** School years, and for each programme the rules it has for them and whether marks have frozen them. */
export async function listGrading(schoolId: string) {
  const [years, programmes, marked] = await Promise.all([
    prisma.academicYear.findMany({
      where: { schoolId, campusId: null },
      select: { id: true, name: true, programmeId: true, current: true, startDate: true, endDate: true },
      orderBy: { startDate: "asc" },
    }),
    prisma.programme.findMany({
      where: { curriculum: { schoolId } },
      include: { curriculum: true, gradingSchemes: { select: { academicYearId: true, rules: true } } },
      orderBy: [{ curriculum: { name: "asc" } }, { gradeFrom: "asc" }, { name: "asc" }],
    }),
    prisma.subjectSection.findMany({
      where: {
        programme: { curriculum: { schoolId } },
        tasks: { some: { submissions: { some: { score: { not: null } } } } },
      },
      select: { programmeId: true, academicYearId: true },
      distinct: ["programmeId", "academicYearId"],
    }),
  ]);
  const frozen = new Set(marked.map((s) => JSON.stringify([s.programmeId, s.academicYearId])));
  return {
    years,
    programmes: programmes
      .map((programme) => ({
        id: programme.id,
        curriculumCode: programme.curriculum.code,
        code: programme.code,
        name: programme.name,
        offered: programme.active && programme.curriculum.active,
        hasTemplate: hasGradingTemplate(programme.curriculum.code, programme.code),
        schemes: programme.gradingSchemes.map((scheme) => ({
          ...scheme,
          frozen: frozen.has(JSON.stringify([programme.id, scheme.academicYearId])),
        })),
      }))
      .filter((programme) => programme.offered || programme.schemes.length),
  };
}
