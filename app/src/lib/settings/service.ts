import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { Ctx } from "@/lib/auth/context";
import { jsonObject } from "@/lib/school-settings";
import { overridesOf, resolveAllSettings, resolveSetting, settingDefinition, type ResolvedSetting } from "./registry";

export class SettingsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const WRITERS = ["SUPER_ADMIN", "CAMPUS_ADMIN"];

/** The campus must be the active one: a client-supplied id is never proof of access. */
async function accessibleCampus(tx: Prisma.TransactionClient | typeof prisma, ctx: Ctx, campusId: string) {
  if (!ctx.allowedCampusIds.includes(campusId)) throw new SettingsError("Campus not found.", 404);
  const campus = await tx.campus.findFirst({
    where: { id: campusId, schoolId: ctx.schoolId, active: true },
    select: {
      id: true,
      settings: true,
      school: {
        select: {
          primaryColor: true,
          accentColor: true,
          timezone: true,
          currency: true,
          modules: true,
          settings: true,
        },
      },
    },
  });
  if (!campus) throw new SettingsError("Campus not found.", 404);
  return campus;
}

export async function getResolvedSettings(ctx: Ctx, campusId: string): Promise<ResolvedSetting[]> {
  const campus = await accessibleCampus(prisma, ctx, campusId);
  return resolveAllSettings(campus.school, campus.settings);
}

async function change(
  ctx: Ctx,
  campusId: string,
  key: string,
  apply: (overrides: Prisma.JsonObject, def: NonNullable<ReturnType<typeof settingDefinition>>) => void,
) {
  if (!WRITERS.includes(ctx.role)) throw new SettingsError("You cannot change settings.", 403);
  const def = settingDefinition(key);
  if (!def) throw new SettingsError("Unknown setting.", 400);
  if (!def.overridableAtCampus)
    throw new SettingsError("This setting is managed by the school and cannot be changed for a campus.", 403);
  return prisma.$transaction(async (tx) => {
    await accessibleCampus(tx, ctx, campusId);
    // Serialize concurrent writers on the campus row before the read-modify-write of its JSON.
    await tx.$queryRaw`SELECT "id" FROM "Campus" WHERE "id" = ${campusId} FOR UPDATE`;
    const campus = await accessibleCampus(tx, ctx, campusId);
    const settings = jsonObject(campus.settings);
    const overrides = { ...overridesOf(campus.settings) };
    const before = resolveSetting(def, campus.school, campus.settings);
    apply(overrides, def);
    settings.overrides = overrides;
    await tx.campus.update({ where: { id: campusId }, data: { settings } });
    const after = resolveSetting(def, campus.school, settings);
    await tx.auditLog.create({
      data: {
        userId: ctx.uid,
        schoolId: ctx.schoolId,
        campusId,
        action: "update",
        entity: "campus-setting",
        entityId: key,
        beforeJson: { key, value: before.value, source: before.source } as Prisma.InputJsonValue,
        afterJson: { key, value: after.value, source: after.source } as Prisma.InputJsonValue,
      },
    });
    return after;
  });
}

export function setCampusOverride(ctx: Ctx, campusId: string, key: string, value: unknown) {
  return change(ctx, campusId, key, (overrides, def) => {
    const parsed = def.schema.safeParse(value);
    if (!parsed.success) throw new SettingsError(`Invalid value for ${key}.`, 400);
    overrides[key] = parsed.data as Prisma.JsonValue;
  });
}

export function clearCampusOverride(ctx: Ctx, campusId: string, key: string) {
  return change(ctx, campusId, key, (overrides) => {
    delete overrides[key];
  });
}
