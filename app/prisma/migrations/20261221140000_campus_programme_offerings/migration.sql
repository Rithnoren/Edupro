-- School defaults are captured per year, then refreshed until the year ends.
ALTER TABLE "AcademicYear" ADD COLUMN "offeringsLocked" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "CampusProgramme" (
    "campusId" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "gradeFrom" INTEGER,
    "gradeTo" INTEGER,
    "schoolActive" BOOLEAN NOT NULL,
    "schoolGradeFrom" INTEGER NOT NULL,
    "schoolGradeTo" INTEGER NOT NULL,
    "historicalEstimate" BOOLEAN NOT NULL DEFAULT false,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,
    CONSTRAINT "CampusProgramme_pkey" PRIMARY KEY ("campusId","programmeId","academicYearId")
);

CREATE INDEX "CampusProgramme_programmeId_idx" ON "CampusProgramme"("programmeId");
CREATE INDEX "CampusProgramme_academicYearId_idx" ON "CampusProgramme"("academicYearId");
ALTER TABLE "CampusProgramme" ADD CONSTRAINT "CampusProgramme_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampusProgramme" ADD CONSTRAINT "CampusProgramme_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "Programme"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampusProgramme" ADD CONSTRAINT "CampusProgramme_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CampusProgramme" ADD CONSTRAINT "CampusProgramme_range_check" CHECK (
  ("gradeFrom" IS NULL) = ("gradeTo" IS NULL)
  AND ("gradeFrom" IS NULL OR "gradeFrom" <= "gradeTo")
  AND "schoolGradeFrom" <= "schoolGradeTo"
);

-- Historical defaults before this migration are estimates, not reconstructed history.
CREATE FUNCTION materialize_campus_programmes(
  school_id TEXT, year_id TEXT DEFAULT NULL, campus_id TEXT DEFAULT NULL, programme_id TEXT DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "CampusProgramme"
    ("campusId", "programmeId", "academicYearId", "schoolActive", "schoolGradeFrom",
     "schoolGradeTo", "historicalEstimate", "updatedAt")
  SELECT c."id", p."id", y."id", p."active" AND cu."active", p."gradeFrom", p."gradeTo",
    y."endDate" + INTERVAL '1 day' <= timezone('UTC', clock_timestamp()), timezone('UTC', clock_timestamp())
  FROM "Campus" c
  JOIN "AcademicYear" y ON y."schoolId" = c."schoolId" AND (y."campusId" IS NULL OR y."campusId" = c."id")
  JOIN "Curriculum" cu ON cu."schoolId" = c."schoolId"
  JOIN "Programme" p ON p."curriculumId" = cu."id" AND (y."programmeId" IS NULL OR y."programmeId" = p."id")
  WHERE c."schoolId" = school_id
    AND NOT y."offeringsLocked"
    AND (campus_id IS NULL OR c."id" = campus_id)
    AND (programme_id IS NULL OR p."id" = programme_id)
    AND (y."id" = year_id OR (year_id IS NULL AND y."endDate" + INTERVAL '1 day' > timezone('UTC', clock_timestamp())))
  ON CONFLICT ("campusId", "programmeId", "academicYearId") DO NOTHING;
END;
$$;

-- Backfill all existing years, including estimates for already-completed years.
DO $$
DECLARE y RECORD;
BEGIN
  FOR y IN SELECT "id", "schoolId" FROM "AcademicYear" LOOP
    PERFORM materialize_campus_programmes(y."schoolId", y."id");
  END LOOP;
END;
$$;

CREATE FUNCTION validate_campus_programme() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  year_row "AcademicYear"%ROWTYPE;
  school_id TEXT;
  programme_row RECORD;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT "schoolId" INTO school_id FROM "Campus" WHERE "id" = OLD."campusId";
    PERFORM 1 FROM "School" WHERE "id" = school_id FOR NO KEY UPDATE;
    SELECT * INTO year_row FROM "AcademicYear" WHERE "id" = OLD."academicYearId";
    IF OLD."locked" OR year_row."offeringsLocked" OR year_row."endDate" + INTERVAL '1 day' <= timezone('UTC', clock_timestamp()) THEN
      RAISE EXCEPTION 'Completed academic year offerings are locked' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  SELECT "schoolId" INTO school_id FROM "Campus" WHERE "id" = NEW."campusId";
  PERFORM 1 FROM "School" WHERE "id" = school_id FOR NO KEY UPDATE;
  SELECT * INTO year_row FROM "AcademicYear" WHERE "id" = NEW."academicYearId";
  SELECT p."gradeFrom", p."gradeTo", p."active" AND cu."active" AS active, cu."schoolId"
    INTO programme_row FROM "Programme" p JOIN "Curriculum" cu ON cu."id" = p."curriculumId"
    WHERE p."id" = NEW."programmeId";
  IF NOT EXISTS (
    SELECT 1 WHERE school_id = programme_row."schoolId" AND year_row."schoolId" = school_id
      AND (year_row."campusId" IS NULL OR year_row."campusId" = NEW."campusId")
      AND (year_row."programmeId" IS NULL OR year_row."programmeId" = NEW."programmeId")
  ) THEN
    RAISE EXCEPTION 'Offering campus, programme and year are incompatible' USING ERRCODE = '23503';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (NEW."campusId", NEW."programmeId", NEW."academicYearId") IS DISTINCT FROM
       (OLD."campusId", OLD."programmeId", OLD."academicYearId") THEN
      RAISE EXCEPTION 'Offering scope cannot be changed' USING ERRCODE = '23514';
    END IF;
    IF OLD."locked" OR year_row."offeringsLocked" OR year_row."endDate" + INTERVAL '1 day' <= timezone('UTC', clock_timestamp()) THEN
      IF NOT (NOT OLD."locked" AND NEW."locked"
        AND (NEW."campusId", NEW."programmeId", NEW."academicYearId", NEW."active", NEW."gradeFrom", NEW."gradeTo",
             NEW."schoolActive", NEW."schoolGradeFrom", NEW."schoolGradeTo", NEW."historicalEstimate",
             NEW."updatedAt", NEW."updatedById")
          IS NOT DISTINCT FROM
            (OLD."campusId", OLD."programmeId", OLD."academicYearId", OLD."active", OLD."gradeFrom", OLD."gradeTo",
             OLD."schoolActive", OLD."schoolGradeFrom", OLD."schoolGradeTo", OLD."historicalEstimate",
             OLD."updatedAt", OLD."updatedById")) THEN
        RAISE EXCEPTION 'Completed academic year offerings are locked' USING ERRCODE = '23514';
      END IF;
      RETURN NEW;
    END IF;
  ELSIF year_row."offeringsLocked" OR
    (year_row."endDate" + INTERVAL '1 day' <= timezone('UTC', clock_timestamp()) AND pg_trigger_depth() = 1) THEN
    RAISE EXCEPTION 'Completed academic year offerings are locked' USING ERRCODE = '23514';
  END IF;
  IF (NEW."schoolActive", NEW."schoolGradeFrom", NEW."schoolGradeTo") IS DISTINCT FROM
     (programme_row.active, programme_row."gradeFrom", programme_row."gradeTo") THEN
    RAISE EXCEPTION 'Offering school defaults must match the current programme' USING ERRCODE = '23514';
  END IF;
  IF NEW."gradeFrom" IS NOT NULL
     AND (TG_OP = 'INSERT' OR (NEW."gradeFrom", NEW."gradeTo") IS DISTINCT FROM (OLD."gradeFrom", OLD."gradeTo"))
     AND (NEW."gradeFrom" < programme_row."gradeFrom" OR NEW."gradeTo" > programme_row."gradeTo") THEN
    RAISE EXCEPTION 'Campus grade range is outside the school programme range' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD."locked" AND NOT NEW."locked" THEN
    RAISE EXCEPTION 'A locked offering cannot be reopened' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "CampusProgramme_validate"
BEFORE INSERT OR UPDATE OR DELETE ON "CampusProgramme"
FOR EACH ROW EXECUTE FUNCTION validate_campus_programme();

CREATE FUNCTION maintain_campus_programmes() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE school_id TEXT;
BEGIN
  IF TG_TABLE_NAME = 'Programme' THEN
    SELECT "schoolId" INTO school_id FROM "Curriculum" WHERE "id" = NEW."curriculumId";
  ELSE
    school_id := NEW."schoolId";
  END IF;
  UPDATE "School" SET "name" = "name" WHERE "id" = school_id;
  IF TG_TABLE_NAME = 'AcademicYear' THEN
    PERFORM materialize_campus_programmes(school_id, NEW."id");
  ELSIF TG_TABLE_NAME = 'Campus' THEN
    PERFORM materialize_campus_programmes(school_id, NULL, NEW."id", NULL);
  ELSE
    PERFORM materialize_campus_programmes(school_id, NULL, NULL, NEW."id");
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "CampusProgramme_new_campus" AFTER INSERT ON "Campus"
FOR EACH ROW EXECUTE FUNCTION maintain_campus_programmes();
CREATE TRIGGER "CampusProgramme_new_programme" AFTER INSERT ON "Programme"
FOR EACH ROW EXECUTE FUNCTION maintain_campus_programmes();
CREATE TRIGGER "CampusProgramme_new_year" AFTER INSERT ON "AcademicYear"
FOR EACH ROW EXECUTE FUNCTION maintain_campus_programmes();

CREATE FUNCTION refresh_campus_programme_defaults() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE school_id TEXT;
BEGIN
  IF TG_TABLE_NAME = 'Programme' THEN
    SELECT "schoolId" INTO school_id FROM "Curriculum" WHERE "id" = NEW."curriculumId";
  ELSE
    school_id := NEW."schoolId";
  END IF;
  UPDATE "School" SET "name" = "name" WHERE "id" = school_id;
  UPDATE "CampusProgramme" cp SET
    "schoolActive" = p."active" AND cu."active",
    "schoolGradeFrom" = p."gradeFrom",
    "schoolGradeTo" = p."gradeTo"
  FROM "Programme" p JOIN "Curriculum" cu ON cu."id" = p."curriculumId", "AcademicYear" y
  WHERE cp."programmeId" = p."id" AND cp."academicYearId" = y."id"
    AND cu."schoolId" = school_id AND NOT cp."locked" AND NOT y."offeringsLocked"
    AND y."endDate" + INTERVAL '1 day' > timezone('UTC', clock_timestamp())
    AND ((TG_TABLE_NAME = 'Programme' AND p."id" = NEW."id")
      OR (TG_TABLE_NAME = 'Curriculum' AND cu."id" = NEW."id"));
  RETURN NEW;
END;
$$;
CREATE TRIGGER "CampusProgramme_programme_defaults"
AFTER UPDATE OF "active", "gradeFrom", "gradeTo" ON "Programme"
FOR EACH ROW EXECUTE FUNCTION refresh_campus_programme_defaults();
CREATE TRIGGER "CampusProgramme_curriculum_defaults"
AFTER UPDATE OF "active" ON "Curriculum"
FOR EACH ROW EXECUTE FUNCTION refresh_campus_programme_defaults();

-- Extending an ended calendar cannot reopen its completed offerings.
CREATE FUNCTION lock_completed_campus_programmes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "School" SET "name" = "name" WHERE "id" = OLD."schoolId";
  IF OLD."offeringsLocked" OR OLD."endDate" + INTERVAL '1 day' <= timezone('UTC', clock_timestamp()) THEN
    NEW."offeringsLocked" := true;
  END IF;
  IF OLD."endDate" + INTERVAL '1 day' <= timezone('UTC', clock_timestamp())
     AND NEW."endDate" + INTERVAL '1 day' > timezone('UTC', clock_timestamp()) THEN
    UPDATE "CampusProgramme" SET "locked" = true
    WHERE "academicYearId" = OLD."id" AND NOT "locked";
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "CampusProgramme_lock_extended_year"
BEFORE UPDATE OF "endDate", "offeringsLocked" ON "AcademicYear"
FOR EACH ROW EXECUTE FUNCTION lock_completed_campus_programmes();

CREATE FUNCTION prevent_campus_offering_scope_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'Campus' AND NEW."schoolId" IS DISTINCT FROM OLD."schoolId" THEN
    IF EXISTS (SELECT 1 FROM "CampusProgramme" WHERE "campusId" = OLD."id") THEN
      RAISE EXCEPTION 'A campus with programme offerings cannot change schools' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Curriculum' AND NEW."schoolId" IS DISTINCT FROM OLD."schoolId" THEN
    IF EXISTS (SELECT 1 FROM "CampusProgramme" cp JOIN "Programme" p ON p."id" = cp."programmeId"
               WHERE p."curriculumId" = OLD."id") THEN
      RAISE EXCEPTION 'A curriculum with programme offerings cannot change schools' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'Programme' AND NEW."curriculumId" IS DISTINCT FROM OLD."curriculumId" THEN
    IF EXISTS (SELECT 1 FROM "CampusProgramme" WHERE "programmeId" = OLD."id") THEN
      RAISE EXCEPTION 'A programme with campus offerings cannot change curriculum' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'AcademicYear' AND
    (NEW."schoolId", NEW."campusId", NEW."programmeId") IS DISTINCT FROM
    (OLD."schoolId", OLD."campusId", OLD."programmeId") THEN
    IF EXISTS (SELECT 1 FROM "CampusProgramme" WHERE "academicYearId" = OLD."id") THEN
      RAISE EXCEPTION 'An academic year with programme offerings cannot change scope' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "CampusProgramme_scope_campus" BEFORE UPDATE OF "schoolId" ON "Campus"
FOR EACH ROW EXECUTE FUNCTION prevent_campus_offering_scope_change();
CREATE TRIGGER "CampusProgramme_scope_curriculum" BEFORE UPDATE OF "schoolId" ON "Curriculum"
FOR EACH ROW EXECUTE FUNCTION prevent_campus_offering_scope_change();
CREATE TRIGGER "CampusProgramme_scope_programme" BEFORE UPDATE OF "curriculumId" ON "Programme"
FOR EACH ROW EXECUTE FUNCTION prevent_campus_offering_scope_change();
CREATE TRIGGER "CampusProgramme_scope_year" BEFORE UPDATE OF "schoolId", "campusId", "programmeId" ON "AcademicYear"
FOR EACH ROW EXECUTE FUNCTION prevent_campus_offering_scope_change();
