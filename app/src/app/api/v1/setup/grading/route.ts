import type { NextRequest } from "next/server";
import { z } from "zod";
import { gradingRules } from "@/lib/academic/grading-scheme";
import * as grading from "@/lib/setup/grading";
import { requireSchoolAdmin, setupFailure } from "@/lib/setup/http";
import { invalidMutation, readJson, respond } from "@/lib/tenancy/http";

const id = z.string().trim().min(1).max(128);
const key = { programmeId: id, academicYearId: id };

const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("save"), ...key, rules: gradingRules }),
  z.strictObject({ action: z.literal("apply-template"), ...key }),
  z.strictObject({ action: z.literal("copy"), ...key, fromAcademicYearId: id }),
]);

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSchoolAdmin(req);
    if (auth.error) return auth.error;
    return respond({ data: await grading.listGrading(auth.actor.schoolId) });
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
    if (!parsed.success) return respond({ error: "Invalid grading command.", details: parsed.error.issues }, 400);
    const input = parsed.data;
    const target = { programmeId: input.programmeId, academicYearId: input.academicYearId };
    const { created } =
      input.action === "save"
        ? await grading.saveScheme(auth.actor, target, input.rules)
        : input.action === "copy"
          ? await grading.copyScheme(auth.actor, target, input.fromAcademicYearId)
          : await grading.applyGradingTemplate(auth.actor, target);
    return respond({ data: target }, created ? 201 : 200);
  } catch (error) {
    return setupFailure(error);
  }
}
