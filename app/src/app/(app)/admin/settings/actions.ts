"use server";

import { prisma } from "@/lib/db";
import { audit } from "@/lib/auth/context";
import { str, go, superAdmin } from "../shared";
import { jsonObject, languages, logoDataUrl, maxLogoBytes } from "@/lib/school-settings";
import { revalidatePath } from "next/cache";

export async function saveSettings(fd: FormData) {
  const ctx = await superAdmin();
  if (!str(fd, "name")) return go("/admin/settings/school", "School name is required.");
  const logo = str(fd, "logoUrl");
  if (logo && !/^https?:\/\//.test(logo)) return go("/admin/settings/school", "Logo must be an http(s) URL.");
  const school = await prisma.school.findUniqueOrThrow({ where: { id: ctx.schoolId } });
  const settings = jsonObject(school.settings);
  const profile = jsonObject(settings.schoolProfile);
  const fields = ["ibCode", "address", "address2", "city", "state", "postalCode", "country", "phone", "loginMessage"];
  for (const field of fields) {
    const value = str(fd, field);
    if (value.length > (field === "loginMessage" ? 2000 : 200)) return go("/admin/settings/school", `${field} is too long.`);
    profile[field] = value;
  }

  const allowedLanguages = languages.map(([code]) => code as string);
  const instruction = str(fd, "instructionLanguage");
  const additional = fd.getAll("additionalLanguages").map(String);
  const session = str(fd, "session");
  const grammar = str(fd, "grammarLanguage");
  const logoFormat = str(fd, "logoFormat");
  if (!allowedLanguages.includes(instruction) || additional.some((value) => !allowedLanguages.includes(value)) ||
      !["may", "november"].includes(session) || !["none", "en-US", "en-GB"].includes(grammar) ||
      !["square", "wide"].includes(logoFormat)) return go("/admin/settings/school", "Invalid school preference.");
  try {
    new Intl.DateTimeFormat("en", { timeZone: str(fd, "timezone") });
  } catch {
    return go("/admin/settings/school", "Please enter a valid IANA time zone, such as Asia/Phnom_Penh.");
  }
  for (const key of ["schoolLogo", "navigationLogo", "printLogo"]) {
    const file = fd.get(key);
    if (file && typeof file !== "string" && file.size > 0) {
      if (file.size > maxLogoBytes) return go("/admin/settings/school", "Each logo must be 200 KB or smaller.");
      try {
        profile[key] = logoDataUrl(new Uint8Array(await file.arrayBuffer()));
      } catch (error) {
        return go("/admin/settings/school", error instanceof Error ? error.message : "Invalid logo.");
      }
    } else if (fd.get(`remove_${key}`) === "on") {
      delete profile[key];
    }
  }
  Object.assign(profile, {
    instructionLanguage: instruction, additionalLanguages: [...new Set(additional)],
    session, grammarLanguage: grammar, logoFormat,
    showSchoolName: fd.get("showSchoolName") === "yes",
    showLoginMessage: fd.get("showLoginMessage") === "on",
  });
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "School" WHERE "id" = ${ctx.schoolId} FOR UPDATE`;
    const current = await tx.school.findUniqueOrThrow({ where: { id: ctx.schoolId }, select: { settings: true } });
    await tx.school.update({
      where: { id: ctx.schoolId },
      data: {
        name: str(fd, "name"), logoUrl: logo || null,
        timezone: str(fd, "timezone") || "UTC",
        settings: { ...jsonObject(current.settings), schoolProfile: profile },
      },
    });
  });
  await audit(ctx, "update", "school", ctx.schoolId);
  revalidatePath("/", "layout");
  return go("/admin/settings/school?saved=1");
}

export async function saveTheme(fd: FormData) {
  const ctx = await superAdmin();
  const theme = str(fd, "theme");
  if (theme !== "classic" && theme !== "purple") return go("/admin/settings/school", "Invalid theme.");
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "School" WHERE "id" = ${ctx.schoolId} FOR UPDATE`;
    const school = await tx.school.findUniqueOrThrow({ where: { id: ctx.schoolId } });
    const settings = jsonObject(school.settings);
    await tx.school.update({ where: { id: ctx.schoolId }, data: { settings: { ...settings, theme } } });
    await tx.auditLog.create({ data: {
      userId: ctx.uid, schoolId: ctx.schoolId, action: "update", entity: "schoolTheme", entityId: ctx.schoolId,
      beforeJson: { theme: typeof settings.theme === "string" ? settings.theme : "classic" }, afterJson: { theme },
    } });
  });
  revalidatePath("/", "layout");
  return go("/admin/settings/school?themeSaved=1#appearance");
}
