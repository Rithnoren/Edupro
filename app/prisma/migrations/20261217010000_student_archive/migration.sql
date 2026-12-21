ALTER TABLE "Student"
  ADD COLUMN "archivedAt" TIMESTAMP(3),
  ADD COLUMN "archivedById" TEXT,
  ADD COLUMN "archivedLoginWasActive" BOOLEAN;

ALTER TABLE "Student" DROP CONSTRAINT "Student_userId_fkey";
ALTER TABLE "Student" ADD CONSTRAINT "Student_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StudentTransfer" DROP CONSTRAINT "StudentTransfer_studentId_fkey";
ALTER TABLE "StudentTransfer" ADD CONSTRAINT "StudentTransfer_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Result" DROP CONSTRAINT "Result_studentId_fkey";
ALTER TABLE "Result" ADD CONSTRAINT "Result_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Result" DROP CONSTRAINT "Result_examId_fkey";
ALTER TABLE "Result" ADD CONSTRAINT "Result_examId_fkey"
  FOREIGN KEY ("examId") REFERENCES "Exam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Result" DROP CONSTRAINT "Result_assignmentId_fkey";
ALTER TABLE "Result" ADD CONSTRAINT "Result_assignmentId_fkey"
  FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Attendance" DROP CONSTRAINT "Attendance_studentId_fkey";
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "prevent_archived_student_login"() RETURNS trigger AS $$
DECLARE
  archived TIMESTAMP(3);
BEGIN
  IF NEW."active" AND NEW."role" = 'STUDENT' THEN
    SELECT "archivedAt" INTO archived FROM "Student"
      WHERE "userId" = NEW."id" FOR UPDATE;
    IF archived IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot enable login for an archived student' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "User_prevent_archived_student_login"
  BEFORE UPDATE OF "active", "role" ON "User"
  FOR EACH ROW EXECUTE FUNCTION "prevent_archived_student_login"();
