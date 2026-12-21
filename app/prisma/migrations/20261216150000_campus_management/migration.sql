ALTER TABLE "Campus" ADD COLUMN "settings" JSONB NOT NULL DEFAULT '{}';

CREATE TABLE "UserCampus" (
  "userId" TEXT NOT NULL,
  "campusId" TEXT NOT NULL,
  CONSTRAINT "UserCampus_pkey" PRIMARY KEY ("userId", "campusId")
);
ALTER TABLE "UserCampus" ADD CONSTRAINT "UserCampus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserCampus" ADD CONSTRAINT "UserCampus_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "StudentTransfer" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "fromCampusId" TEXT NOT NULL,
  "toCampusId" TEXT NOT NULL,
  "fromGrade" TEXT NOT NULL,
  "fromClass" TEXT NOT NULL,
  "toGrade" TEXT NOT NULL,
  "toClass" TEXT NOT NULL,
  "transferredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "transferredById" TEXT NOT NULL,
  CONSTRAINT "StudentTransfer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StudentTransfer_studentId_transferredAt_idx" ON "StudentTransfer"("studentId", "transferredAt");
ALTER TABLE "StudentTransfer" ADD CONSTRAINT "StudentTransfer_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentTransfer" ADD CONSTRAINT "StudentTransfer_fromCampusId_fkey" FOREIGN KEY ("fromCampusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StudentTransfer" ADD CONSTRAINT "StudentTransfer_toCampusId_fkey" FOREIGN KEY ("toCampusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
