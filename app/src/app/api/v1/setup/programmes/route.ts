import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { SetupError, type SetupActor } from "@/lib/setup/errors";
import { requireSchoolAdmin, setupFailure } from "@/lib/setup/http";
import * as programmes from "@/lib/setup/programmes";
import { invalidMutation, readJson, respond } from "@/lib/tenancy/http";

const code = z.string().trim().min(1).max(50);
const level = z.number().int().min(-2).max(99);

const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("save-programme"),
    curriculumCode: code,
    programmeCode: code,
    active: z.boolean(),
    name: z.string().trim().min(1).max(200).optional(),
    shortName: z.string().trim().min(1).max(50).optional(),
    gradeFrom: level.optional(),
    gradeTo: level.optional(),
    levelTerm: z.enum(["GRADE", "YEAR"]).optional(),
    correctionReason: z.string().trim().min(10).max(500).optional(),
  }),
  z.strictObject({ action: z.literal("set-curriculum"), curriculumCode: code, active: z.boolean() }),
  z.strictObject({
    action: z.literal("save-level"),
    level: z.number().int().min(programmes.MIN_LEVEL).max(programmes.MAX_LEVEL),
    name: z.string().trim().min(1).max(100),
  }),
]);

type SaveProgramme = Extract<z.output<typeof command>, { action: "save-programme" }>;

async function saveProgramme(actor: SetupActor, input: SaveProgramme) {
  if ((input.gradeFrom === undefined) !== (input.gradeTo === undefined))
    throw new SetupError("Send both gradeFrom and gradeTo, or neither.");
  const range =
    input.gradeFrom === undefined || input.gradeTo === undefined
      ? null
      : { gradeFrom: input.gradeFrom, gradeTo: input.gradeTo };
  if (range && range.gradeFrom > range.gradeTo) throw new SetupError("gradeFrom cannot be after gradeTo.");

  const existing = await prisma.programme.findFirst({
    where: { code: input.programmeCode, curriculum: { schoolId: actor.schoolId, code: input.curriculumCode } },
    select: { id: true },
  });
  const { active, levelTerm } = input;
  if (existing) {
    await programmes.updateProgramme(actor, existing.id, {
      name: input.name,
      shortName: input.shortName,
      active,
      range,
      levelTerm,
      correctionReason: input.correctionReason ?? null,
      createLevels: true,
    });
    return { id: existing.id, created: false };
  }
  const template = (await programmes.listProgrammes(actor.schoolId))
    .find((group) => group.code === input.curriculumCode)
    ?.programmes.find((item) => item.code === input.programmeCode);
  if (!template) throw new SetupError("Programme not found.", 404);
  const created = await programmes.createProgramme(actor, {
    curriculumCode: input.curriculumCode,
    programmeCode: input.programmeCode,
    name: input.name ?? template.name,
    shortName: input.shortName ?? template.shortName,
    active,
    range,
    levelTerm,
    createLevels: true,
  });
  return { id: created.id, created: true };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSchoolAdmin(req);
    if (auth.error) return auth.error;
    return respond({ data: { curricula: await programmes.listProgrammes(auth.actor.schoolId) } });
  } catch (error) {
    return setupFailure(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireSchoolAdmin(req);
    if (auth.error) return auth.error;
    const invalid = invalidMutation(req);
    if (invalid) return invalid;
    const body = await readJson(req);
    if ("error" in body) return body.error;
    const parsed = command.safeParse(body.value);
    if (!parsed.success) return respond({ error: "Invalid programme command.", details: parsed.error.issues }, 400);
    const input = parsed.data;
    if (input.action === "set-curriculum") {
      await programmes.setCurriculumActive(auth.actor, input.curriculumCode, input.active);
      return respond({ data: { code: input.curriculumCode } });
    }
    if (input.action === "save-level") {
      const grade = await programmes.saveLevel(auth.actor, input.level, input.name);
      return respond({ data: { id: grade.id } });
    }
    const { id, created } = await saveProgramme(auth.actor, input);
    return respond({ data: { id } }, created ? 201 : 200);
  } catch (error) {
    return setupFailure(error);
  }
}
