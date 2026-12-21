import { Prisma } from "@prisma/client";

export async function lockAcademicSetup(tx: Prisma.TransactionClient, schoolId: string) {
  // The write forces stale serializable transactions to retry after a competing setup change.
  await tx.$executeRaw`UPDATE "School" SET "name" = "name" WHERE "id" = ${schoolId}`;
}

export function isAcademicSetupConflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" || (error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))));
}
