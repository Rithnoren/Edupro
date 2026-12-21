import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { jsonObject, profileOf } from "@/lib/school-settings";

export type SchoolSource = {
  primaryColor: string;
  accentColor: string;
  timezone: string;
  currency: string;
  modules: Prisma.JsonValue;
  settings: Prisma.JsonValue;
};

export type SettingDef = {
  key: string;
  label: string;
  /** Branding, entitlements and grading are owned by the school and can never be overridden by a campus. */
  overridableAtCampus: boolean;
  schema: z.ZodType;
  defaultValue: unknown;
  readSchool: (school: SchoolSource) => unknown;
};

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const timezone = z
  .string()
  .min(1)
  .max(64)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone");
const setting = (school: SchoolSource) => jsonObject(school.settings);
const profile = (school: SchoolSource) => profileOf(school.settings);
const module_ = (name: string) => (school: SchoolSource) => jsonObject(school.modules)[name];

const locked = (
  key: string,
  label: string,
  schema: z.ZodType,
  defaultValue: unknown,
  readSchool: SettingDef["readSchool"],
): SettingDef => ({ key, label, overridableAtCampus: false, schema, defaultValue, readSchool });
const overridable = (
  key: string,
  label: string,
  schema: z.ZodType,
  defaultValue: unknown,
  readSchool: SettingDef["readSchool"],
): SettingDef => ({ key, label, overridableAtCampus: true, schema, defaultValue, readSchool });

export const SETTINGS: SettingDef[] = [
  locked("branding.primaryColor", "Primary colour", hex, "#C3EBFA", (s) => s.primaryColor),
  locked("branding.accentColor", "Accent colour", hex, "#FAE27C", (s) => s.accentColor),
  locked("branding.theme", "Theme", z.enum(["classic", "purple"]), "classic", (s) => setting(s).theme),
  locked("branding.schoolLogo", "School logo", z.string(), "", (s) => profile(s).schoolLogo),
  locked("branding.navigationLogo", "Navigation logo", z.string(), "", (s) => profile(s).navigationLogo),
  locked("branding.logoFormat", "Logo format", z.enum(["square", "wide"]), "square", (s) => profile(s).logoFormat),
  locked("branding.showSchoolName", "Show school name", z.boolean(), true, (s) => profile(s).showSchoolName),
  locked("entitlements.finance", "Finance module", z.boolean(), false, module_("finance")),
  locked("entitlements.attendance", "Attendance module", z.boolean(), false, module_("attendance")),
  locked("entitlements.messages", "Messages module", z.boolean(), false, module_("messages")),
  overridable("locale.timezone", "Time zone", timezone, "Asia/Phnom_Penh", (s) => s.timezone),
  overridable("locale.currency", "Currency", z.string().regex(/^[A-Z]{3}$/), "USD", (s) => s.currency),
  overridable(
    "calendar.workingDays",
    "Working days",
    z.array(z.enum(DAYS)).min(1).max(7),
    DAYS.slice(0, 5),
    (s) => setting(s).workingDays,
  ),
  overridable("calendar.dayStart", "Day start", clock, "08:00", (s) => setting(s).dayStart),
  overridable("calendar.dayEnd", "Day end", clock, "16:00", (s) => setting(s).dayEnd),
  overridable(
    "calendar.periodMinutes",
    "Period length (minutes)",
    z.number().int().min(5).max(240),
    60,
    (s) => setting(s).periodMinutes,
  ),
  overridable("calendar.terms", "Terms per year", z.number().int().min(1).max(12), 3, (s) => setting(s).terms),
];

const byKey = new Map(SETTINGS.map((def) => [def.key, def]));
export const settingDefinition = (key: string) => byKey.get(key);

export type SettingSource = "campus" | "school" | "default";
export type ResolvedSetting = {
  key: string;
  label: string;
  value: unknown;
  source: SettingSource;
  overridable: boolean;
};

export function overridesOf(campusSettings: Prisma.JsonValue): Prisma.JsonObject {
  return jsonObject(jsonObject(campusSettings).overrides);
}

/** Campus override, then school default, then the system default. */
export function resolveSetting(
  def: SettingDef,
  school: SchoolSource,
  campusSettings: Prisma.JsonValue,
): ResolvedSetting {
  const overrides = overridesOf(campusSettings);
  let value: unknown;
  let source: SettingSource;
  if (def.overridableAtCampus && def.key in overrides) {
    value = overrides[def.key];
    source = "campus";
  } else {
    const fromSchool = def.readSchool(school);
    const present = fromSchool !== undefined && fromSchool !== null;
    value = present ? fromSchool : def.defaultValue;
    source = present ? "school" : "default";
  }
  return { key: def.key, label: def.label, value, source, overridable: def.overridableAtCampus };
}

export const resolveAllSettings = (school: SchoolSource, campusSettings: Prisma.JsonValue) =>
  SETTINGS.map((def) => resolveSetting(def, school, campusSettings));
