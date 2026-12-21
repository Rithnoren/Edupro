BEGIN;

INSERT INTO "School" ("id", "name") VALUES ('school', 'Test school');
INSERT INTO "Campus" ("id", "schoolId", "name", "code") VALUES
  ('campus', 'school', 'Campus', 'C'),
  ('other-campus', 'school', 'Other campus', 'O');
INSERT INTO "Curriculum" ("id", "schoolId", "code", "name")
  VALUES ('curriculum', 'school', 'IB', 'IB');
INSERT INTO "Programme" ("id", "curriculumId", "code", "name", "gradeFrom", "gradeTo")
  VALUES ('programme', 'curriculum', 'MYP', 'MYP', 1, 5);
INSERT INTO "AcademicYear" ("id", "schoolId", "name", "startDate", "endDate")
  VALUES ('year', 'school', 'Year', '2030-01-01', '2030-12-31');
INSERT INTO "Grade" ("id", "campusId", "level", "name") VALUES
  ('grade', 'campus', 1, 'Year 1'),
  ('other-grade', 'other-campus', 1, 'Year 1');
INSERT INTO "Class" ("id", "campusId", "gradeId", "name")
  VALUES ('homeroom', 'campus', 'grade', 'Homeroom');
INSERT INTO "User" ("id", "schoolId", "campusId", "email", "passwordHash", "name", "role")
  VALUES ('user', 'school', 'campus', 'student@example.invalid', 'test', 'Student', 'STUDENT');
INSERT INTO "Student" ("id", "userId", "campusId", "code", "gradeId", "classId")
  VALUES ('student', 'user', 'campus', 'S1', 'grade', 'homeroom');
INSERT INTO "Subject" ("id", "campusId", "programmeId", "name")
  VALUES ('subject', 'campus', 'programme', 'Maths');
INSERT INTO "SubjectSection" ("id", "campusId", "academicYearId", "programmeId", "subjectId", "name")
  VALUES ('section', 'campus', 'year', 'programme', 'subject', 'Maths A'),
         ('section2', 'campus', 'year', 'programme', 'subject', 'Maths B');
INSERT INTO "StudentYearEnrollment"
  ("id", "campusId", "studentId", "academicYearId", "programmeId", "gradeId", "homeroomId", "startDate")
  VALUES ('year-enrollment', 'campus', 'student', 'year', 'programme', 'grade', 'homeroom', '2030-01-01');
INSERT INTO "SectionEnrollment" ("id", "sectionId", "studentId", "joinedAt")
  VALUES ('enrollment', 'section', 'student', '2030-01-01');
INSERT INTO "TeachingUnit" ("id", "sectionId", "title") VALUES ('unit', 'section', 'Unit');
INSERT INTO "TeachingUnit" ("id", "sectionId", "title") VALUES ('unit2', 'section', 'Other unit');
INSERT INTO "TeachingLesson" ("id", "sectionId", "unitId", "title")
  VALUES ('lesson', 'section', 'unit', 'Lesson');
INSERT INTO "AcademicTask" ("id", "sectionId", "title", "type")
  VALUES ('standalone', 'section', 'Standalone task', 'HOMEWORK');
INSERT INTO "AcademicTask" ("id", "sectionId", "unitId", "teachingLessonId", "title", "type", "maxScore")
  VALUES ('task', 'section', 'unit', 'lesson', 'Task', 'SUMMATIVE', 100);
INSERT INTO "SectionTimetableSlot" ("id", "sectionId", "day", "startTime", "endTime")
  VALUES ('slot', 'section', 'MONDAY', '08:00', '09:00');

DO $$
BEGIN
  BEGIN
    INSERT INTO "StudentYearEnrollment"
      ("id", "campusId", "studentId", "academicYearId", "programmeId", "gradeId", "homeroomId", "startDate")
      VALUES ('duplicate-year', 'campus', 'student', 'year', 'programme', 'grade', 'homeroom', '2030-01-02');
    RAISE EXCEPTION 'Duplicate active year enrollment was allowed';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO "SectionEnrollment" ("id", "sectionId", "studentId", "joinedAt")
      VALUES ('duplicate', 'section', 'student', '2030-02-01');
    RAISE EXCEPTION 'Duplicate active enrollment was allowed';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO "TeachingLesson" ("id", "sectionId", "unitId", "title")
      VALUES ('wrong-unit', 'section2', 'unit', 'Wrong unit');
    RAISE EXCEPTION 'Cross-section unit was allowed';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO "AcademicTask" ("id", "sectionId", "teachingLessonId", "title", "type")
      VALUES ('wrong-lesson', 'section2', 'lesson', 'Wrong lesson', 'HOMEWORK');
    RAISE EXCEPTION 'Cross-section lesson was allowed';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO "AcademicTask" ("id", "sectionId", "unitId", "teachingLessonId", "title", "type")
      VALUES ('wrong-lesson-unit', 'section', 'unit2', 'lesson', 'Wrong unit', 'HOMEWORK');
    RAISE EXCEPTION 'A task and its lesson had different units';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO "SubjectSection" ("id", "campusId", "academicYearId", "programmeId", "subjectId", "name")
      VALUES ('wrong-subject', 'other-campus', 'year', 'programme', 'subject', 'Wrong campus');
    RAISE EXCEPTION 'Cross-campus subject was allowed';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO "StudentYearEnrollment"
      ("id", "campusId", "studentId", "academicYearId", "programmeId", "gradeId", "homeroomId", "startDate", "endDate")
      VALUES ('wrong-grade', 'campus', 'student', 'year', 'programme', 'other-grade', 'homeroom', '2030-01-01', '2030-02-01');
    RAISE EXCEPTION 'Cross-campus grade was allowed';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    UPDATE "SectionEnrollment" SET "leftAt" = '2029-12-31' WHERE "id" = 'enrollment';
    RAISE EXCEPTION 'End before start was allowed';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE "SectionTimetableSlot" SET "startTime" = '25:00' WHERE "id" = 'slot';
    RAISE EXCEPTION 'Invalid time was allowed';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE "AcademicTask" SET "maxScore" = 'NaN'::double precision WHERE "id" = 'task';
    RAISE EXCEPTION 'Invalid max score was allowed';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

UPDATE "SectionEnrollment" SET "leftAt" = '2030-03-01' WHERE "id" = 'enrollment';
INSERT INTO "SectionEnrollment" ("id", "sectionId", "studentId", "joinedAt")
  VALUES ('reenrollment', 'section', 'student', '2030-04-01');

ROLLBACK;
