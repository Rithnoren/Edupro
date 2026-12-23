CREATE TABLE "GradingScheme" (
  "programmeId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "rules" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "updatedById" TEXT,
  CONSTRAINT "GradingScheme_pkey" PRIMARY KEY ("programmeId", "academicYearId"),
  CONSTRAINT "GradingScheme_programmeId_fkey"
    FOREIGN KEY ("programmeId") REFERENCES "Programme"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GradingScheme_academicYearId_fkey"
    FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "GradingScheme_academicYearId_idx" ON "GradingScheme"("academicYearId");
