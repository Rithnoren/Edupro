import type { Prisma, SubjectKind } from "@prisma/client";
import { prisma } from "@/lib/db";
import { subjectTemplate } from "@/lib/academic/subject-templates";
import { lockAcademicSetup } from "@/lib/academic/setup-lock";
import { SetupError, type SetupActor } from "./errors";
import { firstCampus } from "./programmes";

type Tx = Prisma.TransactionClient;

/** Serialises setup changes and returns the campus that holds the school's subjects. */
async function lockedCampus(tx: Tx, actor: SetupActor) {
  await lockAcademicSetup(tx, actor.schoolId);
  const campus = await firstCampus(tx, actor.schoolId);
  if (!campus) throw new SetupError("The school has no active campus.", 409);
  return campus.id;
}

export async function schoolProgramme(tx: Tx, schoolId: string, id: string) {
  const programme = await tx.programme.findFirst({
    where: { id, curriculum: { schoolId } },
    include: { curriculum: true },
  });
  if (!programme) throw new SetupError("Programme not found.", 404);
  return programme;
}

export function requireOffered(programme: Awaited<ReturnType<typeof schoolProgramme>>) {
  if (!programme.active || !programme.curriculum.active)
    throw new SetupError("Offer this programme before adding to it.", 409);
}

function audit(
  tx: Tx,
  actor: SetupActor,
  campusId: string,
  entry: Pick<Prisma.AuditLogUncheckedCreateInput, "action" | "entity" | "entityId" | "beforeJson" | "afterJson">,
) {
  return tx.auditLog.create({ data: { userId: actor.uid, schoolId: actor.schoolId, campusId, ...entry } });
}

export type GroupInput = { groupId?: string; programmeId: string; name: string; position?: number };

export async function saveGroup(actor: SetupActor, input: GroupInput) {
  const { groupId, programmeId, name, position } = input;
  return prisma.$transaction(async (tx) => {
    const campusId = await lockedCampus(tx, actor);
    const programme = await schoolProgramme(tx, actor.schoolId, programmeId);
    const before = groupId ? await tx.subjectGroup.findFirst({ where: { id: groupId, programmeId } }) : null;
    if (groupId && !before) throw new SetupError("Subject group not found.", 404);
    if (!before) requireOffered(programme);
    const group = before
      ? await tx.subjectGroup.update({ where: { id: before.id }, data: { name, position } })
      : await tx.subjectGroup.create({
          data: {
            programmeId,
            name,
            position: position ?? (await tx.subjectGroup.count({ where: { programmeId } })),
          },
        });
    await audit(tx, actor, campusId, {
      action: before ? "update" : "create",
      entity: "subjectGroup",
      entityId: group.id,
      beforeJson: before ? { name: before.name, position: before.position } : undefined,
      afterJson: { programmeId, name: group.name, position: group.position },
    });
    return { id: group.id, created: !before };
  });
}

export async function deleteGroup(actor: SetupActor, groupId: string) {
  await prisma.$transaction(async (tx) => {
    const campusId = await lockedCampus(tx, actor);
    const group = await tx.subjectGroup.findFirst({
      where: { id: groupId, programme: { curriculum: { schoolId: actor.schoolId } } },
      include: { _count: { select: { subjects: true } } },
    });
    if (!group) throw new SetupError("Subject group not found.", 404);
    if (group._count.subjects) throw new SetupError("Move or delete the subjects in this group first.", 409);
    const graded = await tx.gradingScheme.findFirst({
      where: { rules: { path: ["criteria"], array_contains: [{ subjectGroupId: group.id }] } },
      select: { programmeId: true },
    });
    if (graded) throw new SetupError("Grading criteria use this group.", 409);
    await tx.subjectGroup.delete({ where: { id: group.id } });
    await audit(tx, actor, campusId, {
      action: "delete",
      entity: "subjectGroup",
      entityId: group.id,
      beforeJson: { programmeId: group.programmeId, name: group.name },
    });
  });
}

const findSubject = (tx: Tx, campusId: string, id: string) =>
  tx.subject.findFirst({
    where: { id, campusId },
    include: { _count: { select: { lessons: true, sections: true } } },
  });

const audited = (subject: {
  name: string;
  programmeId: string | null;
  groupId: string | null;
  kind: SubjectKind;
  levels: string[];
  active: boolean;
}) => ({
  name: subject.name,
  programmeId: subject.programmeId,
  groupId: subject.groupId,
  kind: subject.kind,
  levels: subject.levels,
  active: subject.active,
});

export type SubjectInput = {
  subjectId?: string;
  programmeId: string;
  name: string;
  groupId?: string | null;
  kind?: SubjectKind;
  levels?: string[];
  active?: boolean;
};

/** Creates a subject, or changes one. Fields left out of a change keep their value. */
export async function saveSubject(actor: SetupActor, input: SubjectInput) {
  const { subjectId, programmeId, name, groupId, kind, levels, active } = input;
  return prisma.$transaction(async (tx) => {
    const campusId = await lockedCampus(tx, actor);
    const programme = await schoolProgramme(tx, actor.schoolId, programmeId);
    const before = subjectId ? await findSubject(tx, campusId, subjectId) : null;
    if (subjectId && !before) throw new SetupError("Subject not found.", 404);
    if (!before || before.programmeId !== programmeId) requireOffered(programme);
    if (before && before.programmeId !== programmeId && (before._count.lessons || before._count.sections))
      throw new SetupError("This subject has classes or lessons and cannot move to another programme.", 409);
    if (groupId && !(await tx.subjectGroup.findFirst({ where: { id: groupId, programmeId } })))
      throw new SetupError("Subject group not found in this programme.", 404);
    const data = { programmeId, name, groupId, kind, levels, active };
    const subject = before
      ? await tx.subject.update({ where: { id: before.id }, data })
      : await tx.subject.create({ data: { campusId, ...data } });
    await audit(tx, actor, campusId, {
      action: before ? "update" : "create",
      entity: "subject",
      entityId: subject.id,
      beforeJson: before ? audited(before) : undefined,
      afterJson: audited(subject),
    });
    return { id: subject.id, created: !before };
  });
}

export async function deleteSubject(actor: SetupActor, subjectId: string) {
  await prisma.$transaction(async (tx) => {
    const campusId = await lockedCampus(tx, actor);
    const subject = await findSubject(tx, campusId, subjectId);
    if (!subject) throw new SetupError("Subject not found.", 404);
    if (subject._count.lessons || subject._count.sections)
      throw new SetupError("This subject has classes or lessons. Make it inactive instead.", 409);
    await tx.subject.delete({ where: { id: subject.id } });
    await audit(tx, actor, campusId, {
      action: "delete",
      entity: "subject",
      entityId: subject.id,
      beforeJson: audited(subject),
    });
  });
}

/** Adds what the programme's template has and the school does not. Existing records are never changed. */
export async function applyTemplate(actor: SetupActor, programmeId: string) {
  return prisma.$transaction(async (tx) => {
    const campusId = await lockedCampus(tx, actor);
    const programme = await schoolProgramme(tx, actor.schoolId, programmeId);
    requireOffered(programme);
    const template = subjectTemplate(programme.curriculum.code, programme.code);
    if (!template) throw new SetupError("There is no template for this programme. Add its subjects one by one.", 404);
    const existing = new Set(
      (await tx.subject.findMany({ where: { campusId, programmeId }, select: { name: true } })).map((s) => s.name),
    );
    let groupsCreated = 0;
    let subjectsCreated = 0;
    for (const [position, item] of template.entries()) {
      const missing = item.subjects.filter((subject) => !existing.has(subject.name));
      if (!missing.length) continue;
      const where = { programmeId_name: { programmeId, name: item.name } };
      let group = await tx.subjectGroup.findUnique({ where });
      if (!group) {
        group = await tx.subjectGroup.create({ data: { programmeId, name: item.name, position } });
        groupsCreated++;
      }
      const groupId = group.id;
      const { count } = await tx.subject.createMany({
        data: missing.map((subject) => ({ campusId, programmeId, groupId, ...subject })),
      });
      subjectsCreated += count;
    }
    if (subjectsCreated)
      await audit(tx, actor, campusId, {
        action: "create",
        entity: "subjectTemplate",
        entityId: programmeId,
        afterJson: { groupsCreated, subjectsCreated },
      });
    return { groupsCreated, subjectsCreated };
  });
}

const subjectFields = { id: true, name: true, groupId: true, kind: true, levels: true, active: true } as const;

/** Programmes that are offered or already hold subjects, plus subjects not yet given a programme. */
export async function listSubjects(schoolId: string) {
  const campus = await firstCampus(prisma, schoolId);
  const campusId = campus?.id ?? "__none__";
  const [programmes, unassigned] = await Promise.all([
    prisma.programme.findMany({
      where: { curriculum: { schoolId } },
      include: {
        curriculum: true,
        subjectGroups: {
          select: { id: true, name: true, position: true },
          orderBy: [{ position: "asc" }, { name: "asc" }],
        },
        subjects: { where: { campusId }, select: subjectFields, orderBy: { name: "asc" } },
      },
      orderBy: [{ curriculum: { name: "asc" } }, { gradeFrom: "asc" }, { name: "asc" }],
    }),
    prisma.subject.findMany({
      where: { campusId, programmeId: null },
      select: subjectFields,
      orderBy: { name: "asc" },
    }),
  ]);
  return {
    programmes: programmes
      .map((programme) => ({
        id: programme.id,
        curriculumCode: programme.curriculum.code,
        code: programme.code,
        name: programme.name,
        offered: programme.active && programme.curriculum.active,
        hasTemplate: !!subjectTemplate(programme.curriculum.code, programme.code),
        groups: programme.subjectGroups,
        subjects: programme.subjects,
      }))
      .filter((programme) => programme.offered || programme.groups.length || programme.subjects.length),
    unassigned,
  };
}
