import type { Prisma } from "@prisma/client";

export async function programmeWithGrading(tx: Prisma.TransactionClient, schoolId: string, programmeId: string) {
  return tx.programme.findFirstOrThrow({ where: { id: programmeId, curriculum: { schoolId } }, include: { boundaries: true } });
}
