/* eslint-disable @typescript-eslint/no-explicit-any */
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { opt } from "@/shared/helpers";
import { studentOptions, examOptions, assignmentOptions } from "@/shared/options";
import { validateResult } from "@/lib/academic/result-validation";
import { makeGradeSnapshot, readGradeSnapshot, reviseGradeSnapshot } from "@/lib/academic/grade-snapshot";
import { programmeWithGrading } from "@/lib/academic/effective-grading";
import { lockAcademicSetup } from "@/lib/academic/setup-lock";
import type { Prisma } from "@prisma/client";

async function snapshotForResult(tx: Prisma.TransactionClient, schoolId: string, v: { studentId: string; examId?: string; assignmentId?: string; score: number }) {
  const student = await tx.student.findFirstOrThrow({
    where: { id: v.studentId, campus: { schoolId } },
    include: { class: true },
  });
  if (!v.examId && !v.assignmentId) throw new Error("An assessment is required to snapshot a result.");
  const assessment = v.examId
    ? await tx.exam.findUniqueOrThrow({ where: { id: v.examId }, select: { maxScore: true } })
    : await tx.assignment.findUniqueOrThrow({ where: { id: v.assignmentId }, select: { maxScore: true } });
  const programme = student.class.programmeId
    ? await programmeWithGrading(tx, schoolId, student.class.programmeId) : null;
  return makeGradeSnapshot(v.score, assessment.maxScore, programme);
}

export const results: Resource = {
  key: "results", label: "Results", singular: "Result", model: "result",
  include: { student: { include: { user: true, class: { include: { programme: { include: { boundaries: true } } } } } }, exam: true, assignment: true },
  sorts: [{ key: "recent", label: "Newest", orderBy: { createdAt: "desc" } }, { key: "score", label: "Score", orderBy: { score: "desc" } }],
  search: [["student", "user", "name"], ["exam", "title"], ["assignment", "title"]],
  campusFrom: "studentId",
  columns: [
    { label: "Student", cell: (r) => <span className="font-semibold">{r.student.user.name}</span> },
    { label: "Assessment", cell: (r) => (r.exam ? `Exam: ${r.exam.title}` : `Assignment: ${r.assignment?.title}`) },
    { label: "Score", cell: (r) => {
        const snapshot = readGradeSnapshot(r.gradeSnapshot);
        return `${r.score} / ${snapshot?.maxScore ?? (r.exam ?? r.assignment)?.maxScore ?? 100}`;
      } },
    { label: "Grade", cell: (r) => {
        const snapshot = readGradeSnapshot(r.gradeSnapshot);
        if (snapshot) return snapshot.grade
          ? <span className="rounded bg-lamaPurpleLight px-2 py-0.5 text-xs font-medium">{snapshot.grade}</span>
          : `${Math.round(snapshot.percent)}%`;
        if (r.student.campusId !== r.campusId) return "Historical grade unavailable";
        const max = (r.exam ?? r.assignment)?.maxScore ?? 100;
        const pct = (r.score / max) * 100;
        const b = [...(r.student.class.programme?.boundaries ?? [])].sort((a: any, c: any) => c.minPercent - a.minPercent).find((x: any) => pct >= x.minPercent);
        return b ? <span className="rounded bg-lamaPurpleLight px-2 py-0.5 text-xs font-medium">{b.grade}</span> : `${Math.round(pct)}%`;
      } },
  ],
  fields: [
    opt({ name: "studentId", label: "Student", type: "select", required: true }, "students", studentOptions),
    opt({ name: "examId", label: "Exam", type: "select", half: true, hint: "Pick an exam OR an assignment" }, "exams", examOptions),
    opt({ name: "assignmentId", label: "Assignment", type: "select", half: true }, "assignments", assignmentOptions),
    { name: "score", label: "Score", type: "number", required: true, half: true },
  ],
  initial: (r) => ({ studentId: r.studentId, examId: r.examId ?? "", assignmentId: r.assignmentId ?? "", score: r.score }),
  async validate(_c, v, campusId, row) {
    if (!!v.examId === !!v.assignmentId) return "Choose either an exam or an assignment.";
    const a = v.examId
      ? await prisma.exam.findUnique({ where: { id: v.examId }, include: { lesson: true } })
      : await prisma.assignment.findUnique({ where: { id: v.assignmentId }, include: { lesson: true } });
    const student = await prisma.student.findUnique({ where: { id: v.studentId }, select: { campusId: true, classId: true } });
    const sameLinks = !!row && row.studentId === v.studentId && row.examId === (v.examId || null)
      && row.assignmentId === (v.assignmentId || null);
    if (sameLinks && row.gradeSnapshot !== null) {
      const snapshot = readGradeSnapshot(row.gradeSnapshot);
      if (snapshot && v.score > snapshot.maxScore) return `Score must not exceed the saved assessment maximum of ${snapshot.maxScore}.`;
    }
    return validateResult(a, student, campusId, v.score, !sameLinks);
  },
  async create(ctx, v, campusId) {
    await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      const gradeSnapshot = await snapshotForResult(tx, ctx.schoolId, { studentId: v.studentId, examId: v.examId, assignmentId: v.assignmentId, score: v.score });
      await tx.result.create({ data: { campusId, studentId: v.studentId, examId: v.examId || null, assignmentId: v.assignmentId || null, score: v.score, gradeSnapshot } });
    });
  },
  async update(ctx, row, v) {
    const changedLinks = row.studentId !== v.studentId ||
      row.examId !== (v.examId || null) || row.assignmentId !== (v.assignmentId || null);
    await prisma.$transaction(async (tx) => {
      await lockAcademicSetup(tx, ctx.schoolId);
      let gradeSnapshot;
      if (row.gradeSnapshot !== null) {
        if (changedLinks) {
          gradeSnapshot = await snapshotForResult(tx, ctx.schoolId, { studentId: v.studentId, examId: v.examId, assignmentId: v.assignmentId, score: v.score });
        } else if (row.score !== v.score) {
          gradeSnapshot = reviseGradeSnapshot(row.gradeSnapshot, v.score);
        }
      }
      await tx.result.update({ where: { id: row.id }, data: { studentId: v.studentId, examId: v.examId || null, assignmentId: v.assignmentId || null, score: v.score, gradeSnapshot } });
    });
  },
  async remove(_c, row) {
    await prisma.result.delete({ where: { id: row.id } });
  },
};
