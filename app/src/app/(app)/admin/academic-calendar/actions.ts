"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAcademicSetupConflict } from "@/lib/academic/setup-lock";
import * as calendar from "@/lib/setup/calendar";
import { SetupError } from "@/lib/setup/errors";
import { str, superAdmin } from "../shared";

const basePath = "/admin/academic-calendar";
const invalidDates = "Enter a name and a valid start and end date.";

function viewPath(fd: FormData) {
  const programme = str(fd, "view_programme");
  return programme ? `${basePath}?programme=${encodeURIComponent(programme)}` : basePath;
}

function go(path: string, error?: string): never {
  return redirect(
    `${path}${path.includes("?") ? "&" : "?"}${error ? `error=${encodeURIComponent(error)}` : "saved=1"}`,
  );
}

function inputs(fd: FormData) {
  return calendar.calendarInput(str(fd, "name"), str(fd, "startDate"), str(fd, "endDate"));
}

function correction(fd: FormData) {
  const reason = str(fd, "correctionReason");
  return fd.get("correction") === "on" && reason.length >= 10 && reason.length <= 500 ? reason : null;
}

/** Runs a calendar change and returns to the screen with its result. */
async function run(
  path: string,
  change: () => Promise<unknown>,
  conflict = "The year changed at the same time. Please try again.",
  duplicate = conflict,
) {
  try {
    await change();
  } catch (error) {
    if (error instanceof SetupError) return go(path, error.message);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return go(path, duplicate);
    if (isAcademicSetupConflict(error)) return go(path, conflict);
    throw error;
  }
  revalidatePath(basePath);
  return go(path);
}

export async function createAcademicYear(fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  const data = inputs(fd);
  if (!data) return go(path, invalidDates);
  return run(path, () => calendar.createYear(ctx, data, str(fd, "programmeId") || null));
}

export async function startAcademicYear(id: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  if (fd.get("confirmStart") !== "on") return go(path, "Confirm that you want to start this year.");
  return run(path, () => calendar.startYear(ctx, id));
}

export async function setCurrentAcademicYear(id: string, fd: FormData) {
  const ctx = await superAdmin();
  return run(
    viewPath(fd),
    () => calendar.setCurrentYear(ctx, id),
    "The current year changed at the same time. Please try again.",
  );
}

export async function clearProgrammeYear(id: string, fd: FormData) {
  const ctx = await superAdmin();
  return run(viewPath(fd), () => calendar.clearProgrammeCurrentYear(ctx, id));
}

export async function createAcademicTerm(yearId: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  const data = inputs(fd);
  if (!data) return go(path, invalidDates);
  return run(
    path,
    () => calendar.createTerm(ctx, yearId, data, correction(fd)),
    undefined,
    "A term with that name already exists.",
  );
}

export async function updateAcademicYear(yearId: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  const data = inputs(fd);
  if (!data) return go(path, invalidDates);
  return run(path, () => calendar.updateYear(ctx, yearId, data, correction(fd)));
}

export async function updateAcademicTerm(termId: string, fd: FormData) {
  const ctx = await superAdmin();
  const path = viewPath(fd);
  const data = inputs(fd);
  if (!data) return go(path, invalidDates);
  return run(
    path,
    () => calendar.updateTerm(ctx, termId, data, correction(fd)),
    "The term changed at the same time. Please try again.",
    "A term with that name already exists.",
  );
}
