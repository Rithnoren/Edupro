CREATE UNIQUE INDEX "Campus_id_schoolId_key" ON "Campus"("id", "schoolId");

ALTER TABLE "AcademicYear" ADD COLUMN "campusId" TEXT;
ALTER TABLE "AcademicYear" ADD CONSTRAINT "AcademicYear_campusId_schoolId_fkey"
  FOREIGN KEY ("campusId", "schoolId") REFERENCES "Campus"("id", "schoolId")
  ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "AcademicYear_schoolId_campusId_idx" ON "AcademicYear"("schoolId", "campusId");
CREATE UNIQUE INDEX "AcademicYear_current_school_key" ON "AcademicYear"("schoolId")
  WHERE "current" = true AND "campusId" IS NULL;
CREATE UNIQUE INDEX "AcademicYear_current_campus_key" ON "AcademicYear"("schoolId", "campusId")
  WHERE "current" = true AND "campusId" IS NOT NULL;
ALTER TABLE "AcademicYear" ADD CONSTRAINT "AcademicYear_valid_dates" CHECK ("startDate" <= "endDate");

CREATE TABLE "AcademicTerm" (
  "id" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startDate" TIMESTAMP(3) NOT NULL,
  "endDate" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AcademicTerm_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AcademicTerm_valid_dates" CHECK ("startDate" <= "endDate"),
  CONSTRAINT "AcademicTerm_academicYearId_fkey" FOREIGN KEY ("academicYearId")
    REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AcademicTerm_academicYearId_name_key" ON "AcademicTerm"("academicYearId", "name");
