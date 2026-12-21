 
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { fmtDate, opt } from "@/shared/helpers";
import { lessonOptions, studentOptions } from "@/shared/options";

export const attendance: Resource = {
  key: "attendance", label: "Attendance", singular: "Attendance record", model: "attendance",
  include: { student: { include: { user: true, class: true } }, lesson: true },
  sorts: [{ key: "date", label: "Date", orderBy: { date: "desc" } }],
  search: [["student", "user", "name"], ["lesson", "class", "name"]],
  campusFrom: "studentId",
  columns: [
    { label: "Student", cell: (r) => <span className="font-semibold">{r.student.user.name}</span> },
    { label: "Class", cell: (r) => r.student.campusId === r.campusId ? r.student.class.name : "—", className: "hidden md:table-cell" },
    { label: "Date", cell: (r) => fmtDate(r.date) },
    { label: "Lesson", cell: (r) => r.lesson?.name ?? "Whole day", className: "hidden md:table-cell" },
    { label: "Status", cell: (r) => (<span className={`rounded px-2 py-0.5 text-xs ${r.present ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{r.present ? "Present" : "Absent"}</span>) },
  ],
  fields: [
    opt({ name: "studentId", label: "Student", type: "select", required: true }, "students", studentOptions),
    { name: "date", label: "Date", type: "date", required: true, half: true },
    opt({ name: "lessonId", label: "Lesson (optional)", type: "select", half: true }, "lessons", lessonOptions),
    { name: "present", label: "Present", type: "checkbox", half: true },
  ],
  initial: (r) => ({ studentId: r.studentId, date: fmtDate(r.date), lessonId: r.lessonId ?? "", present: r.present }),
  async validate(ctx, v, campusId, row) {
    const [student, lesson] = await Promise.all([
      prisma.student.findFirst({ where: { id: v.studentId, campusId }, select: { classId: true, class: { select: { supervisorId: true } } } }),
      v.lessonId ? prisma.lesson.findFirst({ where: { id: v.lessonId, campusId }, select: { classId: true, teacherId: true } }) : null,
    ]);
    if (!student || (v.lessonId && !lesson)) return "Student or lesson is invalid.";
    const unchanged = row && row.studentId === v.studentId && row.lessonId === (v.lessonId || null);
    if (lesson && lesson.classId !== student.classId && (!unchanged || ctx.role === "TEACHER")) {
      return "Student must belong to the lesson's class.";
    }
    if (ctx.role === "TEACHER" && (lesson ? lesson.teacherId !== ctx.profileId : student.class.supervisorId !== ctx.profileId)) {
      return "Teachers can record attendance only for their own lessons or supervised homerooms.";
    }
    return null;
  },
  async create(_c, v, campusId) {
    await prisma.attendance.create({ data: { campusId, studentId: v.studentId, date: v.date, present: !!v.present, lessonId: v.lessonId || null } });
  },
  async update(_c, row, v) {
    await prisma.attendance.update({ where: { id: row.id }, data: { studentId: v.studentId, date: v.date, present: !!v.present, lessonId: v.lessonId || null } });
  },
  async remove(_c, row) {
    await prisma.attendance.delete({ where: { id: row.id } });
  },
};
