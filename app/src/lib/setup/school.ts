import { z } from "zod";
import { prisma } from "@/lib/db";
import { jsonObject, profileOf, profileString } from "@/lib/school-settings";
import { SetupError, type SetupActor } from "./errors";

/** Stored in School.settings.schoolProfile, shared with the School Settings screen. */
const profileFields = ["address", "address2", "city", "state", "postalCode", "country", "phone"] as const;

const text = z.string().trim().max(200);
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);

function isTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const schoolUpdate = z
  .strictObject({
    name: text.min(1),
    timezone: z.string().trim().max(100).refine(isTimeZone, "Use an IANA time zone, such as Asia/Phnom_Penh."),
    currency: z.string().regex(/^[A-Z]{3}$/),
    logoUrl: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .nullable(),
    primaryColor: colour,
    accentColor: colour,
    address: text,
    address2: text,
    city: text,
    state: text,
    postalCode: text,
    country: text,
    phone: text,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Send at least one field to change.");

const columns = {
  name: true,
  timezone: true,
  currency: true,
  logoUrl: true,
  primaryColor: true,
  accentColor: true,
  settings: true,
} as const;

type Stored = {
  name: string;
  timezone: string;
  currency: string;
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
  settings: Parameters<typeof profileOf>[0];
};

function view({ settings, ...school }: Stored) {
  const profile = profileOf(settings);
  const address = Object.fromEntries(profileFields.map((key) => [key, profileString(profile, key)])) as Record<
    (typeof profileFields)[number],
    string
  >;
  return { ...school, ...address };
}

export async function getSchool(schoolId: string) {
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: columns });
  if (!school) throw new SetupError("School not found.", 404);
  return view(school);
}

export async function updateSchool(actor: SetupActor, changes: z.output<typeof schoolUpdate>) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "School" WHERE "id" = ${actor.schoolId} FOR UPDATE`;
    const current = await tx.school.findUniqueOrThrow({ where: { id: actor.schoolId }, select: columns });
    const { name, timezone, currency, logoUrl, primaryColor, accentColor, ...address } = changes;
    const updated = await tx.school.update({
      where: { id: actor.schoolId },
      data: {
        name,
        timezone,
        currency,
        logoUrl,
        primaryColor,
        accentColor,
        settings: {
          ...jsonObject(current.settings),
          schoolProfile: { ...profileOf(current.settings), ...address },
        },
      },
      select: columns,
    });
    const before = view(current);
    const after = view(updated);
    const changed = Object.keys(changes) as (keyof typeof changes)[];
    await tx.auditLog.create({
      data: {
        userId: actor.uid,
        schoolId: actor.schoolId,
        action: "update",
        entity: "school",
        entityId: actor.schoolId,
        beforeJson: Object.fromEntries(changed.map((key) => [key, before[key]])),
        afterJson: Object.fromEntries(changed.map((key) => [key, after[key]])),
      },
    });
    return after;
  });
}
