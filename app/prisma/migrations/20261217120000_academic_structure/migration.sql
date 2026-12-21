-- CreateEnum
CREATE TYPE "YearEnrollmentStatus" AS ENUM ('ENROLLED', 'TRANSFERRED', 'GRADUATED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "AcademicTaskType" AS ENUM ('FORMATIVE', 'SUMMATIVE', 'HOMEWORK');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('SUBMITTED', 'LATE', 'MISSING', 'EXCUSED');

CREATE TYPE "SectionAttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'MEDICAL');

-- CreateTable
CREATE TABLE "StudentYearEnrollment" (
    "id" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "homeroomId" TEXT,
    "status" "YearEnrollmentStatus" NOT NULL DEFAULT 'ENROLLED',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),

    CONSTRAINT "StudentYearEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubjectSection" (
    "id" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "SubjectSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SectionEnrollment" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "SectionEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SectionTeacher" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),

    CONSTRAINT "SectionTeacher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeachingUnit" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,

    CONSTRAINT "TeachingUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeachingLesson" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "unitId" TEXT,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),

    CONSTRAINT "TeachingLesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademicTask" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "unitId" TEXT,
    "teachingLessonId" TEXT,
    "academicTermId" TEXT,
    "title" TEXT NOT NULL,
    "type" "AcademicTaskType" NOT NULL,
    "maxScore" DOUBLE PRECISION,
    "dueAt" TIMESTAMP(3),
    "published" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AcademicTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskSubmission" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "SubmissionStatus" NOT NULL,
    "score" DOUBLE PRECISION,
    "gradeLabel" TEXT,
    "comment" TEXT,
    "content" TEXT,
    "gradeSnapshot" JSONB,
    "submittedAt" TIMESTAMP(3),

    CONSTRAINT "TaskSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SectionTimetableSlot" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "day" "Day" NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,

    CONSTRAINT "SectionTimetableSlot_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SectionAttendance" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "teachingLessonId" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "period" TEXT NOT NULL DEFAULT '',
    "status" "SectionAttendanceStatus" NOT NULL,
    "note" TEXT,
    "recordedById" TEXT NOT NULL,
    CONSTRAINT "SectionAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentYearEnrollment_studentId_academicYearId_idx" ON "StudentYearEnrollment"("studentId", "academicYearId");

-- CreateIndex
CREATE INDEX "StudentYearEnrollment_campusId_academicYearId_idx" ON "StudentYearEnrollment"("campusId", "academicYearId");

-- CreateIndex
CREATE UNIQUE INDEX "SubjectSection_campusId_academicYearId_name_key" ON "SubjectSection"("campusId", "academicYearId", "name");

-- CreateIndex
CREATE INDEX "SectionEnrollment_studentId_sectionId_idx" ON "SectionEnrollment"("studentId", "sectionId");

-- CreateIndex
CREATE INDEX "SectionTeacher_teacherId_sectionId_idx" ON "SectionTeacher"("teacherId", "sectionId");

-- CreateIndex
CREATE INDEX "TeachingUnit_sectionId_idx" ON "TeachingUnit"("sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "TeachingUnit_id_sectionId_key" ON "TeachingUnit"("id", "sectionId");

-- CreateIndex
CREATE INDEX "TeachingLesson_sectionId_unitId_idx" ON "TeachingLesson"("sectionId", "unitId");

-- CreateIndex
CREATE UNIQUE INDEX "TeachingLesson_id_sectionId_key" ON "TeachingLesson"("id", "sectionId");

-- CreateIndex
CREATE UNIQUE INDEX "TeachingLesson_id_unitId_sectionId_key" ON "TeachingLesson"("id", "unitId", "sectionId");

-- CreateIndex
CREATE INDEX "AcademicTask_sectionId_academicTermId_idx" ON "AcademicTask"("sectionId", "academicTermId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskSubmission_taskId_studentId_key" ON "TaskSubmission"("taskId", "studentId");

-- CreateIndex
CREATE INDEX "SectionTimetableSlot_sectionId_idx" ON "SectionTimetableSlot"("sectionId");

CREATE UNIQUE INDEX "SectionAttendance_sectionId_studentId_date_period_key"
  ON "SectionAttendance"("sectionId", "studentId", "date", "period");
CREATE INDEX "SectionAttendance_studentId_date_idx" ON "SectionAttendance"("studentId", "date");

-- AddForeignKey
ALTER TABLE "StudentYearEnrollment" ADD CONSTRAINT "StudentYearEnrollment_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentYearEnrollment" ADD CONSTRAINT "StudentYearEnrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentYearEnrollment" ADD CONSTRAINT "StudentYearEnrollment_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentYearEnrollment" ADD CONSTRAINT "StudentYearEnrollment_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "Programme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentYearEnrollment" ADD CONSTRAINT "StudentYearEnrollment_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentYearEnrollment" ADD CONSTRAINT "StudentYearEnrollment_homeroomId_fkey" FOREIGN KEY ("homeroomId") REFERENCES "Class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectSection" ADD CONSTRAINT "SubjectSection_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectSection" ADD CONSTRAINT "SubjectSection_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectSection" ADD CONSTRAINT "SubjectSection_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "Programme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectSection" ADD CONSTRAINT "SubjectSection_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionEnrollment" ADD CONSTRAINT "SectionEnrollment_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "SubjectSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionEnrollment" ADD CONSTRAINT "SectionEnrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTeacher" ADD CONSTRAINT "SectionTeacher_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "SubjectSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTeacher" ADD CONSTRAINT "SectionTeacher_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeachingUnit" ADD CONSTRAINT "TeachingUnit_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "SubjectSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeachingLesson" ADD CONSTRAINT "TeachingLesson_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "SubjectSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeachingLesson" ADD CONSTRAINT "TeachingLesson_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "TeachingUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicTask" ADD CONSTRAINT "AcademicTask_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "SubjectSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicTask" ADD CONSTRAINT "AcademicTask_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "TeachingUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicTask" ADD CONSTRAINT "AcademicTask_teachingLessonId_fkey" FOREIGN KEY ("teachingLessonId") REFERENCES "TeachingLesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicTask" ADD CONSTRAINT "AcademicTask_academicTermId_fkey" FOREIGN KEY ("academicTermId") REFERENCES "AcademicTerm"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSubmission" ADD CONSTRAINT "TaskSubmission_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "AcademicTask"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskSubmission" ADD CONSTRAINT "TaskSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionTimetableSlot" ADD CONSTRAINT "SectionTimetableSlot_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "SubjectSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SectionAttendance"
  ADD CONSTRAINT "SectionAttendance_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "SubjectSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SectionAttendance_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SectionAttendance_teachingLessonId_fkey" FOREIGN KEY ("teachingLessonId") REFERENCES "TeachingLesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SectionAttendance_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SectionAttendance_lesson_section_fkey" FOREIGN KEY ("teachingLessonId", "sectionId")
    REFERENCES "TeachingLesson"("id", "sectionId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "SectionAttendance_date_check" CHECK ("date" = date_trunc('day', "date"));

-- Keep related records in the same section and campus, including through later edits.
CREATE UNIQUE INDEX "Grade_id_campusId_key" ON "Grade"("id", "campusId");
CREATE UNIQUE INDEX "Class_id_campusId_gradeId_key" ON "Class"("id", "campusId", "gradeId");
CREATE UNIQUE INDEX "Subject_id_campusId_programmeId_key" ON "Subject"("id", "campusId", "programmeId");

ALTER TABLE "StudentYearEnrollment"
  ADD CONSTRAINT "StudentYearEnrollment_grade_campus_fkey"
  FOREIGN KEY ("gradeId", "campusId") REFERENCES "Grade"("id", "campusId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "StudentYearEnrollment_homeroom_scope_fkey"
  FOREIGN KEY ("homeroomId", "campusId", "gradeId") REFERENCES "Class"("id", "campusId", "gradeId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "StudentYearEnrollment_date_check"
  CHECK ("endDate" IS NULL OR "endDate" >= "startDate");
ALTER TABLE "SubjectSection"
  ADD CONSTRAINT "SubjectSection_subject_scope_fkey"
  FOREIGN KEY ("subjectId", "campusId", "programmeId") REFERENCES "Subject"("id", "campusId", "programmeId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "SectionEnrollment"
  ADD CONSTRAINT "SectionEnrollment_date_check" CHECK ("leftAt" IS NULL OR "leftAt" >= "joinedAt");
ALTER TABLE "SectionTeacher"
  ADD CONSTRAINT "SectionTeacher_date_check" CHECK ("endDate" IS NULL OR "endDate" >= "startDate");
ALTER TABLE "TeachingLesson"
  ADD CONSTRAINT "TeachingLesson_unit_section_fkey"
  FOREIGN KEY ("unitId", "sectionId") REFERENCES "TeachingUnit"("id", "sectionId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "TeachingLesson_date_check"
  CHECK (("startsAt" IS NULL AND "endsAt" IS NULL) OR ("startsAt" IS NOT NULL AND "endsAt" IS NOT NULL AND "endsAt" > "startsAt"));
ALTER TABLE "AcademicTask"
  ADD CONSTRAINT "AcademicTask_unit_section_fkey"
  FOREIGN KEY ("unitId", "sectionId") REFERENCES "TeachingUnit"("id", "sectionId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "AcademicTask_lesson_section_fkey"
  FOREIGN KEY ("teachingLessonId", "sectionId") REFERENCES "TeachingLesson"("id", "sectionId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "AcademicTask_lesson_unit_section_fkey"
  FOREIGN KEY ("teachingLessonId", "unitId", "sectionId") REFERENCES "TeachingLesson"("id", "unitId", "sectionId") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "AcademicTask_max_score_check"
  CHECK ("maxScore" IS NULL OR ("maxScore" > 0 AND "maxScore" < 'Infinity'::double precision));
ALTER TABLE "TaskSubmission"
  ADD CONSTRAINT "TaskSubmission_score_check"
  CHECK ("score" IS NULL OR ("score" >= 0 AND "score" < 'Infinity'::double precision));
ALTER TABLE "SectionTimetableSlot"
  ADD CONSTRAINT "SectionTimetableSlot_time_check"
  CHECK ("startTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    AND "endTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "endTime" > "startTime");

CREATE UNIQUE INDEX "SectionEnrollment_active_key"
  ON "SectionEnrollment"("sectionId", "studentId") WHERE "leftAt" IS NULL;
CREATE UNIQUE INDEX "SectionTeacher_active_key"
  ON "SectionTeacher"("sectionId", "teacherId") WHERE "endDate" IS NULL;
CREATE UNIQUE INDEX "StudentYearEnrollment_active_key"
  ON "StudentYearEnrollment"("studentId", "academicYearId") WHERE "endDate" IS NULL AND "status" = 'ENROLLED';
