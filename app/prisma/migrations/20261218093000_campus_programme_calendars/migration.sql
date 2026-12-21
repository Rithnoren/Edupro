ALTER TABLE "AcademicYear" DROP CONSTRAINT "AcademicYear_programme_scope_check";

DROP INDEX "AcademicYear_current_programme_key";
CREATE UNIQUE INDEX "AcademicYear_current_programme_key" ON "AcademicYear"("schoolId", "programmeId")
  WHERE "current" AND "programmeId" IS NOT NULL AND "campusId" IS NULL;
CREATE UNIQUE INDEX "AcademicYear_current_campus_programme_key" ON "AcademicYear"("schoolId", "campusId", "programmeId")
  WHERE "current" AND "campusId" IS NOT NULL AND "programmeId" IS NOT NULL;
