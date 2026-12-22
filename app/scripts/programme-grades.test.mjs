import { test } from "node:test";
import assert from "node:assert/strict";
import { AcademicError, setProgrammeGrades } from "../src/lib/academic/commands.ts";

const ctx = {
  uid: "admin",
  schoolId: "school",
  role: "CAMPUS_ADMIN",
  allowedCampusIds: ["campus"],
};
const command = {
  action: "set-programme-grades",
  campusId: "campus",
  programmeId: "programme",
  gradeIds: ["grade-1"],
};

function transaction({ existingClass = null, campus = { id: "campus" }, gradeLevel = 1 } = {}) {
  const changes = [];
  return {
    changes,
    campus: { findFirst: async () => campus },
    school: { findUniqueOrThrow: async () => ({ settings: {} }) },
    $queryRaw: async () => [],
    programme: {
      findFirst: async () => ({
        id: "programme",
        active: true,
        gradeFrom: 1,
        gradeTo: 2,
        curriculum: { active: true },
      }),
    },
    grade: { findMany: async () => [{ id: "grade-1", level: gradeLevel }] },
    studentYearEnrollment: { findFirst: async () => null },
    sectionGrade: { findFirst: async () => null },
    class: { findFirst: async () => existingClass },
    programmeGrade: {
      deleteMany: async (args) => changes.push(["delete", args]),
      createMany: async (args) => changes.push(["create", args]),
    },
    auditLog: { create: async (args) => changes.push(["audit", args]) },
  };
}

test("saving a campus selection rejects grades used by existing classes", async () => {
  const tx = transaction({ existingClass: { id: "class" } });
  await assert.rejects(() => setProgrammeGrades(tx, ctx, command), {
    name: "Error",
    message: /existing classes/,
  });
  assert.deepEqual(tx.changes, []);
});

test("saving campus selections checks access and persists only campus mappings", async () => {
  const denied = transaction({ campus: null });
  await assert.rejects(() => setProgrammeGrades(denied, ctx, command), AcademicError);
  assert.deepEqual(denied.changes, []);

  const tx = transaction();
  await setProgrammeGrades(tx, ctx, command);
  assert.deepEqual(
    tx.changes.map(([action]) => action),
    ["delete", "create", "audit"],
  );
  assert.deepEqual(tx.changes[1][1].data, [
    {
      programmeId: "programme",
      campusId: "campus",
      gradeId: "grade-1",
    },
  ]);
});

test("saving a grade outside the school programme range changes nothing", async () => {
  const tx = transaction({ gradeLevel: 3 });
  await assert.rejects(() => setProgrammeGrades(tx, ctx, command), {
    message: /within the programme's range/,
  });
  assert.deepEqual(tx.changes, []);
});
