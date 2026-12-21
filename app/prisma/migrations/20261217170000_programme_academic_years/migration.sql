ALTER TABLE "AcademicYear" ADD COLUMN "programmeId" TEXT;
ALTER TABLE "AcademicYear" ADD CONSTRAINT "AcademicYear_programmeId_fkey"
  FOREIGN KEY ("programmeId") REFERENCES "Programme"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "AcademicYear" ADD CONSTRAINT "AcademicYear_programme_scope_check"
  CHECK ("programmeId" IS NULL OR "campusId" IS NULL);

DROP INDEX "AcademicYear_current_school_key";
DROP INDEX "AcademicYear_current_campus_key";
CREATE UNIQUE INDEX "AcademicYear_current_school_key" ON "AcademicYear"("schoolId")
  WHERE "current" AND "campusId" IS NULL AND "programmeId" IS NULL;
CREATE UNIQUE INDEX "AcademicYear_current_campus_key" ON "AcademicYear"("schoolId", "campusId")
  WHERE "current" AND "campusId" IS NOT NULL AND "programmeId" IS NULL;
CREATE UNIQUE INDEX "AcademicYear_current_programme_key" ON "AcademicYear"("schoolId", "programmeId")
  WHERE "current" AND "programmeId" IS NOT NULL;
CREATE INDEX "AcademicYear_programmeId_idx" ON "AcademicYear"("programmeId");

CREATE FUNCTION check_academic_year_programme() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."programmeId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Programme" p JOIN "Curriculum" c ON c."id" = p."curriculumId"
    WHERE p."id" = NEW."programmeId" AND c."schoolId" = NEW."schoolId"
  ) THEN RAISE EXCEPTION 'Academic year programme belongs to another school' USING ERRCODE = '23503'; END IF;
  IF TG_OP = 'UPDATE' AND NEW."programmeId" IS DISTINCT FROM OLD."programmeId" AND (
    EXISTS (SELECT 1 FROM "StudentYearEnrollment" e WHERE e."academicYearId" = OLD."id") OR
    EXISTS (SELECT 1 FROM "SubjectSection" s WHERE s."academicYearId" = OLD."id")
  ) THEN RAISE EXCEPTION 'Cannot change the programme of an academic year in use' USING ERRCODE = '23503'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "AcademicYear_programme_check"
BEFORE INSERT OR UPDATE OF "programmeId", "schoolId" ON "AcademicYear"
FOR EACH ROW EXECUTE FUNCTION check_academic_year_programme();

CREATE FUNCTION protect_year_programme_school() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'Programme' THEN
    IF NEW."curriculumId" IS DISTINCT FROM OLD."curriculumId"
      AND EXISTS (SELECT 1 FROM "AcademicYear" y WHERE y."programmeId" = OLD."id") THEN
      RAISE EXCEPTION 'Cannot change curriculum while programme years exist' USING ERRCODE = '23503';
    END IF;
  ELSIF TG_TABLE_NAME = 'Curriculum' THEN
    IF NEW."schoolId" IS DISTINCT FROM OLD."schoolId"
      AND EXISTS (SELECT 1 FROM "Programme" p JOIN "AcademicYear" y ON y."programmeId" = p."id" WHERE p."curriculumId" = OLD."id") THEN
      RAISE EXCEPTION 'Cannot change school while programme years exist' USING ERRCODE = '23503';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Programme_protect_year_scope" BEFORE UPDATE OF "curriculumId" ON "Programme"
FOR EACH ROW EXECUTE FUNCTION protect_year_programme_school();
CREATE TRIGGER "Curriculum_protect_year_scope" BEFORE UPDATE OF "schoolId" ON "Curriculum"
FOR EACH ROW EXECUTE FUNCTION protect_year_programme_school();

CREATE OR REPLACE FUNCTION check_year_enrollment_school() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Campus" c
    JOIN "Student" s ON s."id" = NEW."studentId"
    JOIN "User" u ON u."id" = s."userId" AND u."schoolId" = c."schoolId"
    JOIN "AcademicYear" y ON y."id" = NEW."academicYearId" AND y."schoolId" = c."schoolId"
      AND (y."campusId" IS NULL OR y."campusId" = c."id")
      AND (y."programmeId" IS NULL OR y."programmeId" = NEW."programmeId")
    JOIN "Programme" p ON p."id" = NEW."programmeId"
    JOIN "Curriculum" cur ON cur."id" = p."curriculumId" AND cur."schoolId" = c."schoolId"
    WHERE c."id" = NEW."campusId"
  ) THEN RAISE EXCEPTION 'Year enrollment school, campus or programme mismatch' USING ERRCODE = '23503'; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION check_section_school() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Campus" c
    JOIN "AcademicYear" y ON y."id" = NEW."academicYearId" AND y."schoolId" = c."schoolId"
      AND (y."campusId" IS NULL OR y."campusId" = c."id")
      AND (y."programmeId" IS NULL OR y."programmeId" = NEW."programmeId")
    JOIN "Programme" p ON p."id" = NEW."programmeId"
    JOIN "Curriculum" cur ON cur."id" = p."curriculumId" AND cur."schoolId" = c."schoolId"
    WHERE c."id" = NEW."campusId"
  ) THEN RAISE EXCEPTION 'Section school, campus or programme mismatch' USING ERRCODE = '23503'; END IF;
  RETURN NEW;
END;
$$;
