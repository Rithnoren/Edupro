ALTER TABLE "AuditLog"
  ADD COLUMN "schoolId" TEXT,
  ADD COLUMN "beforeJson" JSONB,
  ADD COLUMN "afterJson" JSONB;

UPDATE "AuditLog" a SET "schoolId" = COALESCE(
  (SELECT c."schoolId" FROM "Campus" c WHERE c."id" = a."campusId"),
  (SELECT u."schoolId" FROM "User" u WHERE u."id" = a."userId")
);
CREATE INDEX "AuditLog_schoolId_createdAt_idx" ON "AuditLog"("schoolId", "createdAt");

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "StudentYearEnrollment"
  ADD CONSTRAINT "StudentYearEnrollment_no_overlap"
  EXCLUDE USING gist ("studentId" WITH =, "academicYearId" WITH =, tsrange("startDate", "endDate", '[]') WITH &&);

ALTER TABLE "SectionEnrollment"
  ADD CONSTRAINT "SectionEnrollment_no_overlap"
  EXCLUDE USING gist ("sectionId" WITH =, "studentId" WITH =, tsrange("joinedAt", "leftAt", '[]') WITH &&);

ALTER TABLE "SectionTeacher"
  ADD CONSTRAINT "SectionTeacher_no_overlap"
  EXCLUDE USING gist ("sectionId" WITH =, "teacherId" WITH =, tsrange("startDate", "endDate", '[]') WITH &&);

CREATE FUNCTION check_year_enrollment_school() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Campus" c
    JOIN "Student" s ON s."id" = NEW."studentId"
    JOIN "User" u ON u."id" = s."userId" AND u."schoolId" = c."schoolId"
    JOIN "AcademicYear" y ON y."id" = NEW."academicYearId" AND y."schoolId" = c."schoolId"
      AND (y."campusId" IS NULL OR y."campusId" = c."id")
    JOIN "Programme" p ON p."id" = NEW."programmeId"
    JOIN "Curriculum" cur ON cur."id" = p."curriculumId" AND cur."schoolId" = c."schoolId"
    WHERE c."id" = NEW."campusId"
  ) THEN RAISE EXCEPTION 'Year enrollment school or campus mismatch' USING ERRCODE = '23503'; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION protect_academic_school_identity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE referenced BOOLEAN := FALSE;
BEGIN
  IF TG_TABLE_NAME = 'User' THEN
    IF NEW."schoolId" IS DISTINCT FROM OLD."schoolId" THEN
      SELECT EXISTS (SELECT 1 FROM "Student" s WHERE s."userId" = OLD."id" AND (
        EXISTS (SELECT 1 FROM "StudentYearEnrollment" e WHERE e."studentId" = s."id") OR
        EXISTS (SELECT 1 FROM "SectionEnrollment" e WHERE e."studentId" = s."id")))
        OR EXISTS (SELECT 1 FROM "Teacher" t JOIN "SectionTeacher" a ON a."teacherId" = t."id" WHERE t."userId" = OLD."id")
        INTO referenced;
    END IF;
  ELSIF TG_TABLE_NAME = 'Campus' THEN
    IF NEW."schoolId" IS DISTINCT FROM OLD."schoolId" THEN
      SELECT EXISTS (SELECT 1 FROM "StudentYearEnrollment" e WHERE e."campusId" = OLD."id")
        OR EXISTS (SELECT 1 FROM "SubjectSection" s WHERE s."campusId" = OLD."id") INTO referenced;
    END IF;
  ELSIF TG_TABLE_NAME = 'AcademicYear' THEN
    IF NEW."schoolId" IS DISTINCT FROM OLD."schoolId" OR NEW."campusId" IS DISTINCT FROM OLD."campusId" THEN
      SELECT EXISTS (SELECT 1 FROM "StudentYearEnrollment" e WHERE e."academicYearId" = OLD."id")
        OR EXISTS (SELECT 1 FROM "SubjectSection" s WHERE s."academicYearId" = OLD."id") INTO referenced;
    END IF;
  ELSIF TG_TABLE_NAME = 'Programme' THEN
    IF NEW."curriculumId" IS DISTINCT FROM OLD."curriculumId" THEN
      SELECT EXISTS (SELECT 1 FROM "StudentYearEnrollment" e WHERE e."programmeId" = OLD."id")
        OR EXISTS (SELECT 1 FROM "SubjectSection" s WHERE s."programmeId" = OLD."id") INTO referenced;
    END IF;
  ELSIF TG_TABLE_NAME = 'Curriculum' THEN
    IF NEW."schoolId" IS DISTINCT FROM OLD."schoolId" THEN
      SELECT EXISTS (SELECT 1 FROM "Programme" p WHERE p."curriculumId" = OLD."id" AND (
        EXISTS (SELECT 1 FROM "StudentYearEnrollment" e WHERE e."programmeId" = p."id") OR
        EXISTS (SELECT 1 FROM "SubjectSection" s WHERE s."programmeId" = p."id"))) INTO referenced;
    END IF;
  ELSIF TG_TABLE_NAME = 'Student' THEN
    IF NEW."userId" IS DISTINCT FROM OLD."userId" THEN
      SELECT EXISTS (SELECT 1 FROM "StudentYearEnrollment" e WHERE e."studentId" = OLD."id")
        OR EXISTS (SELECT 1 FROM "SectionEnrollment" e WHERE e."studentId" = OLD."id") INTO referenced;
    END IF;
  ELSIF TG_TABLE_NAME = 'Teacher' THEN
    IF NEW."userId" IS DISTINCT FROM OLD."userId" THEN
      SELECT EXISTS (SELECT 1 FROM "SectionTeacher" a WHERE a."teacherId" = OLD."id") INTO referenced;
    END IF;
  END IF;
  IF referenced THEN RAISE EXCEPTION 'Cannot change school identity while academic records refer to it' USING ERRCODE = '23503'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "User_protect_academic_school" BEFORE UPDATE OF "schoolId" ON "User" FOR EACH ROW EXECUTE FUNCTION protect_academic_school_identity();
CREATE TRIGGER "Campus_protect_academic_school" BEFORE UPDATE OF "schoolId" ON "Campus" FOR EACH ROW EXECUTE FUNCTION protect_academic_school_identity();
CREATE TRIGGER "AcademicYear_protect_academic_school" BEFORE UPDATE OF "schoolId", "campusId" ON "AcademicYear" FOR EACH ROW EXECUTE FUNCTION protect_academic_school_identity();
CREATE TRIGGER "Programme_protect_academic_school" BEFORE UPDATE OF "curriculumId" ON "Programme" FOR EACH ROW EXECUTE FUNCTION protect_academic_school_identity();
CREATE TRIGGER "Curriculum_protect_academic_school" BEFORE UPDATE OF "schoolId" ON "Curriculum" FOR EACH ROW EXECUTE FUNCTION protect_academic_school_identity();
CREATE TRIGGER "Student_protect_academic_identity" BEFORE UPDATE OF "userId" ON "Student" FOR EACH ROW EXECUTE FUNCTION protect_academic_school_identity();
CREATE TRIGGER "Teacher_protect_academic_identity" BEFORE UPDATE OF "userId" ON "Teacher" FOR EACH ROW EXECUTE FUNCTION protect_academic_school_identity();
CREATE TRIGGER "StudentYearEnrollment_school_check"
BEFORE INSERT OR UPDATE OF "studentId", "campusId", "academicYearId", "programmeId" ON "StudentYearEnrollment"
FOR EACH ROW EXECUTE FUNCTION check_year_enrollment_school();

CREATE FUNCTION check_section_school() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Campus" c
    JOIN "AcademicYear" y ON y."id" = NEW."academicYearId" AND y."schoolId" = c."schoolId"
      AND (y."campusId" IS NULL OR y."campusId" = c."id")
    JOIN "Programme" p ON p."id" = NEW."programmeId"
    JOIN "Curriculum" cur ON cur."id" = p."curriculumId" AND cur."schoolId" = c."schoolId"
    WHERE c."id" = NEW."campusId"
  ) THEN RAISE EXCEPTION 'Section school or campus mismatch' USING ERRCODE = '23503'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "SubjectSection_school_check"
BEFORE INSERT OR UPDATE OF "campusId", "academicYearId", "programmeId" ON "SubjectSection"
FOR EACH ROW EXECUTE FUNCTION check_section_school();

CREATE FUNCTION check_section_member_school() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'SectionEnrollment' THEN
    IF NOT EXISTS (
      SELECT 1 FROM "SubjectSection" sec JOIN "Campus" c ON c."id" = sec."campusId"
      JOIN "Student" s ON s."id" = NEW."studentId"
      JOIN "User" u ON u."id" = s."userId" AND u."schoolId" = c."schoolId"
      WHERE sec."id" = NEW."sectionId"
    ) THEN RAISE EXCEPTION 'Student and section school mismatch' USING ERRCODE = '23503'; END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM "SubjectSection" sec JOIN "Campus" c ON c."id" = sec."campusId"
      JOIN "Teacher" t ON t."id" = NEW."teacherId"
      JOIN "User" u ON u."id" = t."userId" AND u."schoolId" = c."schoolId"
      WHERE sec."id" = NEW."sectionId"
    ) THEN RAISE EXCEPTION 'Teacher and section school mismatch' USING ERRCODE = '23503'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "SectionEnrollment_school_check"
BEFORE INSERT OR UPDATE OF "studentId", "sectionId" ON "SectionEnrollment"
FOR EACH ROW EXECUTE FUNCTION check_section_member_school();
CREATE TRIGGER "SectionTeacher_school_check"
BEFORE INSERT OR UPDATE OF "teacherId", "sectionId" ON "SectionTeacher"
FOR EACH ROW EXECUTE FUNCTION check_section_member_school();

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "StudentYearEnrollment" e JOIN "Campus" c ON c."id" = e."campusId"
    JOIN "Student" s ON s."id" = e."studentId" JOIN "User" u ON u."id" = s."userId"
    JOIN "AcademicYear" y ON y."id" = e."academicYearId"
    JOIN "Programme" p ON p."id" = e."programmeId" JOIN "Curriculum" cur ON cur."id" = p."curriculumId"
    WHERE u."schoolId" <> c."schoolId" OR y."schoolId" <> c."schoolId"
      OR (y."campusId" IS NOT NULL AND y."campusId" <> c."id") OR cur."schoolId" <> c."schoolId"
  ) OR EXISTS (
    SELECT 1 FROM "SubjectSection" sec JOIN "Campus" c ON c."id" = sec."campusId"
    JOIN "AcademicYear" y ON y."id" = sec."academicYearId"
    JOIN "Programme" p ON p."id" = sec."programmeId" JOIN "Curriculum" cur ON cur."id" = p."curriculumId"
    WHERE y."schoolId" <> c."schoolId" OR (y."campusId" IS NOT NULL AND y."campusId" <> c."id")
      OR cur."schoolId" <> c."schoolId"
  ) OR EXISTS (
    SELECT 1 FROM "SectionEnrollment" e JOIN "SubjectSection" sec ON sec."id" = e."sectionId"
    JOIN "Campus" c ON c."id" = sec."campusId" JOIN "Student" s ON s."id" = e."studentId"
    JOIN "User" u ON u."id" = s."userId" WHERE u."schoolId" <> c."schoolId"
  ) OR EXISTS (
    SELECT 1 FROM "SectionTeacher" a JOIN "SubjectSection" sec ON sec."id" = a."sectionId"
    JOIN "Campus" c ON c."id" = sec."campusId" JOIN "Teacher" t ON t."id" = a."teacherId"
    JOIN "User" u ON u."id" = t."userId" WHERE u."schoolId" <> c."schoolId"
  ) THEN RAISE EXCEPTION 'Existing academic records contain cross-school or cross-campus links'; END IF;
END;
$$;
