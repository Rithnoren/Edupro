import type { NextRequest } from "next/server";
import { z } from "zod";
import * as calendar from "@/lib/setup/calendar";
import { SetupError, type SetupActor } from "@/lib/setup/errors";
import { requireSchoolAdmin, setupFailure } from "@/lib/setup/http";
import { invalidMutation, readJson, respond } from "@/lib/tenancy/http";

const id = z.string().trim().min(1).max(128);
const dates = { name: z.string().trim().min(1).max(100), startDate: z.iso.date(), endDate: z.iso.date() };
const correctionReason = z.string().trim().min(10).max(500).optional();

const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create-year"), ...dates, programmeId: id.nullable().optional() }),
  z.strictObject({ action: z.literal("update-year"), yearId: id, ...dates, correctionReason }),
  z.strictObject({ action: z.literal("set-current-year"), yearId: id }),
  z.strictObject({ action: z.literal("clear-programme-year"), yearId: id }),
  z.strictObject({ action: z.literal("start-year"), yearId: id, confirm: z.literal(true) }),
  z.strictObject({ action: z.literal("create-term"), yearId: id, ...dates, correctionReason }),
  z.strictObject({ action: z.literal("update-term"), termId: id, ...dates, correctionReason }),
]);

function datesOf(input: { name: string; startDate: string; endDate: string }) {
  const data = calendar.calendarInput(input.name, input.startDate, input.endDate);
  if (!data) throw new SetupError("The start date must be on or before the end date.");
  return data;
}

async function run(actor: SetupActor, input: z.output<typeof command>) {
  switch (input.action) {
    case "create-year": {
      const year = await calendar.createYear(actor, datesOf(input), input.programmeId ?? null);
      return { id: year.id };
    }
    case "update-year":
      await calendar.updateYear(actor, input.yearId, datesOf(input), input.correctionReason ?? null);
      return { id: input.yearId };
    case "set-current-year":
      await calendar.setCurrentYear(actor, input.yearId);
      return { id: input.yearId };
    case "clear-programme-year":
      await calendar.clearProgrammeCurrentYear(actor, input.yearId);
      return { id: input.yearId };
    case "start-year":
      await calendar.startYear(actor, input.yearId);
      return { id: input.yearId };
    case "create-term": {
      const term = await calendar.createTerm(actor, input.yearId, datesOf(input), input.correctionReason ?? null);
      return { id: term.id };
    }
    case "update-term":
      await calendar.updateTerm(actor, input.termId, datesOf(input), input.correctionReason ?? null);
      return { id: input.termId };
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireSchoolAdmin(req);
    if (auth.error) return auth.error;
    return respond({ data: { years: await calendar.listCalendar(auth.actor.schoolId) } });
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
    if (!parsed.success) return respond({ error: "Invalid calendar command.", details: parsed.error.issues }, 400);
    const data = await run(auth.actor, parsed.data);
    return respond({ data }, parsed.data.action.startsWith("create-") ? 201 : 200);
  } catch (error) {
    return setupFailure(error);
  }
}
