import { z } from "zod";

const id = z.string().trim().min(1).max(128);
const title = z.string().trim().min(1).max(200);
const date = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const academicCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("link-guardian"),
    studentId: id, parentId: id,
  }),
  z.strictObject({
    action: z.literal("unlink-guardian"),
    studentId: id, parentId: id,
  }),
  z.strictObject({
    action: z.literal("set-programme-grades"),
    campusId: id, programmeId: id, gradeIds: z.array(id).max(100),
  }),
  z.strictObject({
    action: z.literal("set-section-grades"),
    sectionId: id, gradeIds: z.array(id).max(100),
  }),
  z.strictObject({
    action: z.literal("create-year-enrollment"),
    campusId: id, studentId: id, academicYearId: id, programmeId: id,
    gradeId: id, homeroomId: id.nullable(), startDate: date,
  }),
  z.strictObject({
    action: z.literal("create-section"),
    campusId: id, academicYearId: id, programmeId: id, subjectId: id, name: title,
  }),
  z.strictObject({
    action: z.literal("enroll-student"),
    sectionId: id, studentId: id, joinedAt: date,
  }),
  z.strictObject({
    action: z.literal("assign-teacher"),
    sectionId: id, teacherId: id, startDate: date,
  }),
  z.strictObject({
    action: z.literal("end-enrollment"),
    enrollmentId: id, leftAt: date,
  }),
  z.strictObject({
    action: z.literal("end-teacher-assignment"),
    assignmentId: id, endDate: date,
  }),
  z.strictObject({
    action: z.literal("end-year-enrollment"),
    enrollmentId: id, endDate: date, status: z.enum(["TRANSFERRED", "GRADUATED", "WITHDRAWN"]),
  }),
  z.strictObject({
    action: z.literal("create-unit"), sectionId: id, title,
  }),
  z.strictObject({
    action: z.literal("rename-section"), sectionId: id, name: title,
  }),
  z.strictObject({
    action: z.literal("rename-unit"), sectionId: id, unitId: id, title,
  }),
  z.strictObject({
    action: z.literal("create-lesson"),
    sectionId: id, unitId: id.nullable(), title, startsAt: date.nullable(), endsAt: date.nullable(),
  }),
  z.strictObject({
    action: z.literal("create-task"),
    sectionId: id, unitId: id.nullable(), teachingLessonId: id.nullable(),
    academicTermId: id.nullable(), title,
    type: z.enum(["FORMATIVE", "SUMMATIVE", "HOMEWORK"]),
    maxScore: z.number().finite().positive().nullable(), dueAt: date.nullable(), published: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("create-timetable-slot"), sectionId: id,
    day: z.enum(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  }),
  z.strictObject({
    action: z.literal("update-timetable-slot"), sectionId: id, slotId: id,
    day: z.enum(["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  }),
  z.strictObject({
    action: z.literal("delete-timetable-slot"), sectionId: id, slotId: id,
  }),
  z.strictObject({
    action: z.literal("submit-task"), sectionId: id, taskId: id, content: z.string().trim().min(1).max(50000),
  }),
  z.strictObject({
    action: z.literal("record-score"), sectionId: id, taskId: id, studentId: id,
    score: z.number().finite().min(0), comment: z.string().trim().max(10000).nullable(),
  }),
  z.strictObject({
    action: z.literal("record-attendance"), sectionId: id, studentId: id,
    teachingLessonId: id.nullable(), date: z.iso.date().transform((value) => new Date(`${value}T00:00:00Z`)),
    period: z.string().trim().max(50), status: z.enum(["PRESENT", "ABSENT", "LATE", "EXCUSED", "MEDICAL"]),
    note: z.string().trim().max(10000).nullable(),
  }),
  z.strictObject({
    action: z.literal("update-task"),
    sectionId: id, taskId: id, unitId: id.nullable(), teachingLessonId: id.nullable(),
    academicTermId: id.nullable(), title,
    type: z.enum(["FORMATIVE", "SUMMATIVE", "HOMEWORK"]),
    maxScore: z.number().finite().positive().nullable(), dueAt: date.nullable(), published: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("update-lesson"),
    sectionId: id, lessonId: id, unitId: id.nullable(), title, startsAt: date.nullable(), endsAt: date.nullable(),
  }),
]);

export type AcademicCommand = z.output<typeof academicCommand>;
