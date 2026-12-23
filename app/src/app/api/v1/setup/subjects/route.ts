import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireSchoolAdmin, setupFailure } from "@/lib/setup/http";
import * as subjects from "@/lib/setup/subjects";
import { invalidMutation, readJson, respond } from "@/lib/tenancy/http";

const id = z.string().trim().min(1).max(128);
const name = z.string().trim().min(1).max(100);

const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("save-group"),
    groupId: id.optional(),
    programmeId: id,
    name,
    position: z.number().int().min(0).max(999).optional(),
  }),
  z.strictObject({ action: z.literal("delete-group"), groupId: id }),
  z.strictObject({
    action: z.literal("save-subject"),
    subjectId: id.optional(),
    programmeId: id,
    name,
    groupId: id.nullable().optional(),
    kind: z.enum(["SUBJECT", "CORE_COURSE"]).optional(),
    levels: z
      .array(z.string().trim().min(1).max(20))
      .max(6)
      .refine((levels) => new Set(levels).size === levels.length, "Levels must be different.")
      .optional(),
    active: z.boolean().optional(),
  }),
  z.strictObject({ action: z.literal("delete-subject"), subjectId: id }),
  z.strictObject({ action: z.literal("apply-template"), programmeId: id }),
]);

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSchoolAdmin(req);
    if (auth.error) return auth.error;
    return respond({ data: await subjects.listSubjects(auth.actor.schoolId) });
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
    if (!parsed.success) return respond({ error: "Invalid subject command.", details: parsed.error.issues }, 400);
    const input = parsed.data;
    switch (input.action) {
      case "save-group":
      case "save-subject": {
        const { created, id } =
          input.action === "save-group"
            ? await subjects.saveGroup(auth.actor, input)
            : await subjects.saveSubject(auth.actor, input);
        return respond({ data: { id } }, created ? 201 : 200);
      }
      case "delete-group":
        await subjects.deleteGroup(auth.actor, input.groupId);
        return respond({ data: { id: input.groupId } });
      case "delete-subject":
        await subjects.deleteSubject(auth.actor, input.subjectId);
        return respond({ data: { id: input.subjectId } });
      case "apply-template":
        return respond({ data: await subjects.applyTemplate(auth.actor, input.programmeId) });
    }
  } catch (error) {
    return setupFailure(error);
  }
}
