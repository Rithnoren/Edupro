-- CreateTable
CREATE TABLE "StudentGuardian" (
    "studentId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "studentUserId" TEXT NOT NULL,
    "parentUserId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentGuardian_pkey" PRIMARY KEY ("studentId","parentId")
);

-- CreateIndex
CREATE INDEX "StudentGuardian_parentId_idx" ON "StudentGuardian"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "User_id_schoolId_key" ON "User"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Parent_id_userId_key" ON "Parent"("id", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_id_userId_key" ON "Student"("id", "userId");

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Parent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StudentGuardian"
  ADD CONSTRAINT "StudentGuardian_student_identity_fkey"
    FOREIGN KEY ("studentId", "studentUserId") REFERENCES "Student"("id", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "StudentGuardian_parent_identity_fkey"
    FOREIGN KEY ("parentId", "parentUserId") REFERENCES "Parent"("id", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "StudentGuardian_student_school_fkey"
    FOREIGN KEY ("studentUserId", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "StudentGuardian_parent_school_fkey"
    FOREIGN KEY ("parentUserId", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE RESTRICT;

INSERT INTO "StudentGuardian" ("studentId", "parentId", "studentUserId", "parentUserId", "schoolId")
SELECT s."id", p."id", s."userId", p."userId", u."schoolId"
FROM "Student" s
JOIN "Parent" p ON p."id" = s."parentId"
JOIN "User" u ON u."id" = s."userId";

CREATE FUNCTION sync_legacy_student_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD."parentId" IS DISTINCT FROM NEW."parentId" AND OLD."parentId" IS NOT NULL THEN
    DELETE FROM "StudentGuardian" WHERE "studentId" = NEW."id" AND "parentId" = OLD."parentId";
  END IF;
  IF NEW."parentId" IS NOT NULL THEN
    INSERT INTO "StudentGuardian" ("studentId", "parentId", "studentUserId", "parentUserId", "schoolId")
    SELECT NEW."id", p."id", NEW."userId", p."userId", u."schoolId"
    FROM "Parent" p JOIN "User" u ON u."id" = NEW."userId"
    WHERE p."id" = NEW."parentId"
    ON CONFLICT ("studentId", "parentId") DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Student_sync_legacy_parent"
AFTER INSERT OR UPDATE OF "parentId" ON "Student"
FOR EACH ROW EXECUTE FUNCTION sync_legacy_student_parent();

CREATE FUNCTION protect_legacy_student_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."studentId" = OLD."studentId" AND NEW."parentId" = OLD."parentId" THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM "Student" WHERE "id" = OLD."studentId" AND "parentId" = OLD."parentId") THEN
    RAISE EXCEPTION 'Cannot remove the current legacy parent link directly' USING ERRCODE = '23503';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "StudentGuardian_protect_legacy_parent"
BEFORE DELETE OR UPDATE OF "studentId", "parentId" ON "StudentGuardian"
FOR EACH ROW EXECUTE FUNCTION protect_legacy_student_parent();
