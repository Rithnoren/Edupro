import type { NextRequest } from "next/server";
import { getSchool, schoolUpdate, updateSchool } from "@/lib/setup/school";
import { requireSchoolAdmin, setupFailure } from "@/lib/setup/http";
import { invalidMutation, readJson, respond } from "@/lib/tenancy/http";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSchoolAdmin(req);
    if (auth.error) return auth.error;
    return respond({ data: await getSchool(auth.actor.schoolId) });
  } catch (error) {
    return setupFailure(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireSchoolAdmin(req);
    if (auth.error) return auth.error;
    const invalid = invalidMutation(req);
    if (invalid) return invalid;
    const body = await readJson(req);
    if ("error" in body) return body.error;
    const parsed = schoolUpdate.safeParse(body.value);
    if (!parsed.success) return respond({ error: "Invalid school details.", details: parsed.error.issues }, 400);
    return respond({ data: await updateSchool(auth.actor, parsed.data) });
  } catch (error) {
    return setupFailure(error);
  }
}
