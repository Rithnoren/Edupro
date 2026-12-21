import { after, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/lib/db.ts";
import { results } from "../src/app/(app)/results/definition.tsx";
import { makeGradeSnapshot } from "../src/lib/academic/grade-snapshot.ts";

const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
if (!/^edupro_snapshot_test_[a-f0-9]{12}$/.test(database)) {
  throw new Error("Run this test only against a dedicated edupro_snapshot_test database.");
}

after(async () => prisma.$disconnect());

test("saved results retain their scale after configuration changes", async () => {
  const source = await prisma.result.findFirstOrThrow({
    where: { examId: { not: null }, student: { class: { programmeId: { not: null } } } },
    include: { exam: true, student: { include: { class: { include: { programme: { include: { boundaries: true } } } } } } },
  });
  const programme = source.student.class.programme;
  assert.ok(programme);
  assert.ok(source.exam);
  const values = { studentId: source.studentId, examId: source.exam.id, score: 81.125 };
  await results.create({}, values, source.campusId);
  const saved = await prisma.result.findFirstOrThrow({ where: values, orderBy: { createdAt: "desc" } });
  assert.ok(saved.gradeSnapshot);
  assert.equal(saved.gradeSnapshot.grade, makeGradeSnapshot(values.score, source.exam.maxScore, programme).grade);

  await prisma.gradeBoundary.updateMany({ where: { programmeId: programme.id }, data: { grade: "changed" } });
  await prisma.exam.update({ where: { id: source.exam.id }, data: { maxScore: 200 } });
  await results.update({}, saved, { ...values, score: 80 });
  const revised = await prisma.result.findUniqueOrThrow({ where: { id: saved.id } });
  assert.equal(revised.gradeSnapshot.maxScore, source.exam.maxScore);
  assert.equal(revised.gradeSnapshot.grade, makeGradeSnapshot(80, source.exam.maxScore, programme).grade);

  const old = await prisma.result.create({
    data: { campusId: source.campusId, studentId: source.studentId, examId: source.exam.id, score: 60 },
  });
  await results.update({}, old, { studentId: old.studentId, examId: old.examId, score: 65 });
  const oldAfter = await prisma.result.findUniqueOrThrow({ where: { id: old.id } });
  assert.equal(oldAfter.gradeSnapshot, null);
});
