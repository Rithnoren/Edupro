"use server";

import { Prisma } from "@prisma/client";
import { programmeCatalog } from "@/lib/academic/programme-catalog";
import { isAcademicSetupConflict } from "@/lib/academic/setup-lock";
import { SetupError } from "@/lib/setup/errors";
import { createProgramme, updateProgramme } from "@/lib/setup/programmes";
import { go, str, superAdmin } from "../../shared";

const path = "/admin/settings/academic-functions";

function names(fd: FormData) {
  const shortName = str(fd, "shortName");
  const name = str(fd, "name");
  if (!shortName || shortName.length > 50 || !name || name.length > 200) return null;
  return { shortName, name };
}

const invalidNames = "Enter a short name (up to 50 characters) and a full title (up to 200 characters).";

function gradeRange(fd: FormData) {
  const from = str(fd, "gradeFrom"),
    to = str(fd, "gradeTo");
  const gradeFrom = Number(from),
    gradeTo = Number(to);
  if (
    !from ||
    !to ||
    !Number.isInteger(gradeFrom) ||
    !Number.isInteger(gradeTo) ||
    gradeFrom < -2 ||
    gradeTo > 99 ||
    gradeFrom > gradeTo
  )
    return null;
  return { gradeFrom, gradeTo };
}

export async function saveProgrammeSettings(id: string, fd: FormData) {
  const ctx = await superAdmin();
  const labels = names(fd);
  if (!labels) return go(path, invalidNames);
  const range = gradeRange(fd);
  if ((fd.has("gradeFrom") || fd.has("gradeTo")) && !range)
    return go(path, "Choose a valid grade range from -2 to 99.");
  const reason = str(fd, "correctionReason");
  const correctionReason = fd.get("correction") === "on" && reason.length >= 10 && reason.length <= 500 ? reason : null;
  try {
    await updateProgramme(ctx, id, { ...labels, active: fd.get("active") === "on", range, correctionReason });
  } catch (error) {
    if (error instanceof SetupError) return go(path, error.message);
    if (isAcademicSetupConflict(error)) return go(path, "Settings changed at the same time. Please try again.");
    throw error;
  }
  return go(`${path}?saved=1`);
}

export async function createCatalogueProgramme(curriculumCode: string, programmeCode: string, fd: FormData) {
  const ctx = await superAdmin();
  const curriculum = programmeCatalog.find((item) => item.code === curriculumCode);
  if (!curriculum?.programmes.some((item) => item.code === programmeCode)) return go(path, "Programme not found.");
  const labels = names(fd);
  if (!labels) return go(path, invalidNames);
  try {
    await createProgramme(ctx, { curriculumCode, programmeCode, ...labels });
  } catch (error) {
    if (error instanceof SetupError) return go(path, error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      return go(path, "This programme already exists. Refresh the page to edit it.");
    throw error;
  }
  return go(`${path}?saved=1`);
}
