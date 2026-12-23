CREATE TYPE "SubjectKind" AS ENUM ('SUBJECT', 'CORE_COURSE');

CREATE TABLE "SubjectGroup" (
  "id" TEXT NOT NULL,
  "programmeId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "SubjectGroup_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SubjectGroup_programmeId_fkey"
    FOREIGN KEY ("programmeId") REFERENCES "Programme"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SubjectGroup_programmeId_name_key" ON "SubjectGroup"("programmeId", "name");

ALTER TABLE "Subject"
  ADD COLUMN "groupId" TEXT,
  ADD COLUMN "kind" "SubjectKind" NOT NULL DEFAULT 'SUBJECT',
  ADD COLUMN "levels" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true,
  ADD CONSTRAINT "Subject_groupId_fkey"
    FOREIGN KEY ("groupId") REFERENCES "SubjectGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A name is now unique within a programme. Subjects without a programme still cannot share a name.
DROP INDEX "Subject_campusId_name_key";
CREATE UNIQUE INDEX "Subject_campusId_programmeId_name_key"
  ON "Subject"("campusId", "programmeId", "name") NULLS NOT DISTINCT;

-- A subject's group belongs to its programme. Moving a subject to another programme leaves the group.
CREATE FUNCTION check_subject_group() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."programmeId" IS DISTINCT FROM OLD."programmeId"
     AND NEW."groupId" IS NOT DISTINCT FROM OLD."groupId" THEN
    NEW."groupId" := NULL;
  END IF;
  IF NEW."groupId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "SubjectGroup" g WHERE g."id" = NEW."groupId" AND g."programmeId" = NEW."programmeId"
  ) THEN
    RAISE EXCEPTION 'Subject group belongs to another programme' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "Subject_group_check"
BEFORE INSERT OR UPDATE OF "groupId", "programmeId" ON "Subject"
FOR EACH ROW EXECUTE FUNCTION check_subject_group();
