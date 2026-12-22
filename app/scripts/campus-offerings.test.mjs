import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { SignJWT } from "jose";

const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
if (!/^edupro_offering_test_[a-f0-9]{12}$/.test(database)) throw new Error("Use a dedicated offering test database.");
const base = process.env.BASE ?? "http://127.0.0.1:31771";
const prisma = new PrismaClient();
const now = Date.now();
const email = (role) => `${role}-${now}@test.invalid`;
let school,
  campus,
  secondCampus,
  admin,
  campusAdmin,
  teacher,
  outsider,
  otherProgramme,
  p,
  q,
  r,
  year,
  futureYear,
  pastYear,
  subject,
  grades,
  student,
  homeroom;

async function cookieFor(user, profileId = null) {
  const token = await new SignJWT({
    uid: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    schoolId: user.schoolId,
    campusId: user.campusId,
    profileId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  return `edupro_session=${token}`;
}

async function post(cookie, body, origin = base) {
  const response = await fetch(`${base}/api/academic`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json", origin },
    body: JSON.stringify(body),
    redirect: "manual",
  });
  return { status: response.status, ...(await response.json()) };
}

async function get(cookie, query = "") {
  const response = await fetch(`${base}/api/academic${query}`, { headers: { cookie }, redirect: "manual" });
  return { status: response.status, ...(await response.json()) };
}

const offer = (programme, patch = {}) => ({
  action: "set-campus-programme",
  campusId: campus.id,
  programmeId: programme.id,
  academicYearId: year.id,
  active: true,
  gradeFrom: null,
  gradeTo: null,
  ...patch,
});
const clear = (programme, academicYearId = year.id) => ({
  action: "clear-campus-programme",
  campusId: campus.id,
  programmeId: programme.id,
  academicYearId,
});
const rowOf = (programme, academicYearId = year.id) =>
  prisma.campusProgramme.findUnique({
    where: { campusId_programmeId_academicYearId: { campusId: campus.id, programmeId: programme.id, academicYearId } },
  });
async function entry(cookie, programme, academicYearId = year.id) {
  const { data } = await get(cookie, "?view=catalog");
  return {
    offered: data.campusProgrammes.find((item) => item.campusId === campus.id && item.programmeId === programme.id),
    offering: data.campusOfferings.find(
      (item) =>
        item.campusId === campus.id && item.programmeId === programme.id && item.academicYearId === academicYearId,
    ),
    programmes: data.offeringProgrammes,
  };
}

before(async () => {
  school = await prisma.school.create({ data: { name: "Offering School" } });
  campus = await prisma.campus.create({ data: { schoolId: school.id, name: "Main", code: "M" } });
  secondCampus = await prisma.campus.create({ data: { schoolId: school.id, name: "Second", code: "S" } });
  const otherSchool = await prisma.school.create({ data: { name: "Other School" } });
  const otherCampus = await prisma.campus.create({ data: { schoolId: otherSchool.id, name: "Other", code: "O" } });
  admin = await prisma.user.create({
    data: { schoolId: school.id, name: "Admin", email: email("admin"), passwordHash: "x", role: "SUPER_ADMIN" },
  });
  campusAdmin = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      name: "Campus admin",
      email: email("campus-admin"),
      passwordHash: "x",
      role: "CAMPUS_ADMIN",
    },
  });
  outsider = await prisma.user.create({
    data: {
      schoolId: otherSchool.id,
      campusId: otherCampus.id,
      name: "Other",
      email: email("other"),
      passwordHash: "x",
      role: "CAMPUS_ADMIN",
    },
  });
  const teacherUser = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      name: "Teacher",
      email: email("teacher"),
      passwordHash: "x",
      role: "TEACHER",
    },
  });
  teacher = await prisma.teacher.create({
    data: { userId: teacherUser.id, campusId: campus.id, code: "T1" },
    include: { user: true },
  });

  const curriculum = await prisma.curriculum.create({ data: { schoolId: school.id, code: "CAM", name: "Cambridge" } });
  const programme = (code, extra = {}) =>
    prisma.programme.create({
      data: { curriculumId: curriculum.id, code, name: code, gradeFrom: 1, gradeTo: 6, ...extra },
    });
  [p, q, r] = [await programme("P"), await programme("Q"), await programme("R", { active: false })];
  const otherCurriculum = await prisma.curriculum.create({
    data: { schoolId: otherSchool.id, code: "IB", name: "IB" },
  });
  otherProgramme = await prisma.programme.create({
    data: { curriculumId: otherCurriculum.id, code: "X", name: "X", gradeFrom: 1, gradeTo: 6 },
  });

  year = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: "Year",
      current: true,
      startDate: new Date(now - 7 * 86_400_000),
      endDate: new Date(now + 365 * 86_400_000),
    },
  });
  futureYear = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: "Future year",
      startDate: new Date(now + 366 * 86_400_000),
      endDate: new Date(now + 730 * 86_400_000),
    },
  });
  pastYear = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: "Past year",
      startDate: new Date(now - 730 * 86_400_000),
      endDate: new Date(now - 365 * 86_400_000),
    },
  });
  grades = [];
  for (let level = 1; level <= 6; level++)
    grades.push(await prisma.grade.create({ data: { campusId: campus.id, name: `Year ${level}`, level } }));
  homeroom = await prisma.class.create({
    data: { campusId: campus.id, gradeId: grades[2].id, name: "Grade 3 A", programmeId: p.id },
  });
  const studentUser = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      name: "Student",
      email: email("student"),
      passwordHash: "x",
      role: "STUDENT",
    },
  });
  student = await prisma.student.create({
    data: { userId: studentUser.id, campusId: campus.id, gradeId: grades[2].id, classId: homeroom.id, code: "S1" },
  });
  subject = await prisma.subject.create({ data: { campusId: campus.id, name: "Maths" } });
});

after(async () => prisma.$disconnect());

test("each year initially inherits the school programme and range", async () => {
  const cookie = await cookieFor(admin);
  const { offered, offering } = await entry(cookie, p);
  assert.deepEqual([offered.gradeFrom, offered.gradeTo, offered.source], [1, 6, "school"]);
  assert.equal(offering.offered, true);
  assert.equal((await entry(cookie, r)).offered, undefined, "a programme the school switched off is not offered");
  assert.equal((await entry(cookie, r)).offering.offered, false);
  assert.deepEqual([(await rowOf(p)).gradeFrom, (await rowOf(p)).schoolGradeTo], [null, 6]);
  assert.equal((await rowOf(p, pastYear.id)).historicalEstimate, true);
});

test("a campus can narrow the range; the narrower range applies to later academic commands and is audited", async () => {
  const cookie = await cookieFor(admin);
  const narrowed = await post(cookie, offer(p, { gradeFrom: 2, gradeTo: 5 }));
  assert.deepEqual(
    [narrowed.status, narrowed.data.gradeFrom, narrowed.data.gradeTo, narrowed.data.source],
    [200, 2, 5, "campus"],
  );
  const { offered } = await entry(cookie, p);
  assert.deepEqual([offered.gradeFrom, offered.gradeTo, offered.source], [2, 5, "campus"]);
  const outside = await post(cookie, {
    action: "set-programme-grades",
    campusId: campus.id,
    programmeId: p.id,
    gradeIds: [grades[0].id],
  });
  assert.equal(outside.status, 409, "global grade selection must include the existing reusable class");
  assert.equal(
    (
      await post(cookie, {
        action: "set-programme-grades",
        campusId: campus.id,
        programmeId: p.id,
        gradeIds: [grades[2].id],
      })
    ).status,
    200,
  );
  const audit = await prisma.auditLog.findFirst({
    where: { action: "set-campus-programme", campusId: campus.id, entityId: p.id },
    orderBy: { createdAt: "desc" },
  });
  assert.deepEqual(
    [audit.beforeJson.gradeFrom, audit.afterJson.gradeFrom, audit.organizationId],
    [1, 2, school.organizationId],
  );
});

test("a section in the selected year blocks narrowing or switching off", async () => {
  const cookie = await cookieFor(admin);
  const subjectP = await prisma.subject.create({ data: { campusId: campus.id, programmeId: p.id, name: "Maths P" } });
  const section = await post(cookie, {
    action: "create-section",
    campusId: campus.id,
    programmeId: p.id,
    academicYearId: year.id,
    subjectId: subjectP.id,
    name: "Maths P",
  });
  assert.equal(section.status, 201);
  assert.equal(
    (await post(cookie, { action: "set-section-grades", sectionId: section.data.id, gradeIds: [grades[2].id] })).status,
    200,
  );
  const narrower = await post(cookie, offer(p, { gradeFrom: 4, gradeTo: 6 }));
  assert.equal(narrower.status, 409);
  assert.match(narrower.error, /section/i);
  const off = await post(cookie, offer(p, { active: false }));
  assert.equal(off.status, 409);
  const row = await rowOf(p);
  assert.deepEqual([row.active, row.gradeFrom, row.gradeTo], [true, 2, 5]);
  await prisma.programmeGrade.deleteMany({ where: { campusId: campus.id, programmeId: p.id } });
});

test("ranges must be complete, ordered and inside the school range", async () => {
  const cookie = await cookieFor(admin);
  for (const range of [
    { gradeFrom: 0, gradeTo: 5 },
    { gradeFrom: 2, gradeTo: 7 },
    { gradeFrom: 5, gradeTo: 2 },
    { gradeFrom: 2, gradeTo: null },
  ]) {
    assert.equal((await post(cookie, offer(q, range))).status, 400, JSON.stringify(range));
  }
  assert.equal((await post(cookie, { ...offer(q), gradeFrom: 1.5, gradeTo: 3 })).status, 400);
  assert.equal((await post(cookie, { ...offer(q), extra: true })).status, 400);
  assert.deepEqual([(await rowOf(q)).active, (await rowOf(q)).gradeFrom], [true, null]);
});

test("a programme can be switched off for a campus and back to the school default", async () => {
  const cookie = await cookieFor(admin);
  const section = {
    action: "create-section",
    campusId: campus.id,
    academicYearId: year.id,
    programmeId: q.id,
    subjectId: subject.id,
    name: "Maths Q",
  };
  const off = await post(cookie, offer(q, { active: false, gradeFrom: 2, gradeTo: 3 }));
  assert.deepEqual([off.status, off.data.offered, off.data.source], [200, false, "campus"]);
  assert.deepEqual(
    [(await rowOf(q)).gradeFrom, (await rowOf(q)).active],
    [null, false],
    "a switched-off programme stores no range",
  );
  const { offered, offering } = await entry(cookie, q);
  assert.deepEqual([offered, offering.offered], [undefined, false]);
  const blocked = await post(cookie, section);
  assert.equal(blocked.status, 400);
  assert.match(blocked.error, /unavailable/);
  const back = await post(cookie, clear(q));
  assert.deepEqual([back.status, back.data.offered, back.data.source], [200, true, "school"]);
  assert.equal((await rowOf(q)).active, true);
  // Reusable subjects do not prevent a year-specific change; a section does.
  const subjectQ = await prisma.subject.create({ data: { campusId: campus.id, programmeId: q.id, name: "Maths Q" } });
  assert.equal((await post(cookie, { ...section, subjectId: subjectQ.id })).status, 201);
});

test("switching on with no range restores the school default", async () => {
  const cookie = await cookieFor(admin);
  assert.equal((await post(cookie, offer(q))).status, 200);
  assert.equal((await rowOf(q)).gradeFrom, null);
  assert.equal((await post(cookie, offer(r))).status, 409, "the school has switched this programme off");
  assert.equal(
    (await post(cookie, { ...offer(q, { active: false }) })).status,
    409,
    "an active section blocks switching off",
  );
});

test("only administrators of the campus can change offerings", async () => {
  const teacherCookie = await cookieFor(teacher.user, teacher.id);
  assert.equal((await post(teacherCookie, offer(q, { gradeFrom: 2, gradeTo: 3 }))).status, 403);
  assert.equal((await post(await cookieFor(outsider), offer(q, { gradeFrom: 2, gradeTo: 3 }))).status, 404);
  const adminCookie = await cookieFor(admin);
  assert.equal((await post(adminCookie, offer(q, { gradeFrom: 2, gradeTo: 3 }), "http://other.invalid")).status, 403);
  assert.equal(
    (await post(adminCookie, { ...offer(q, { gradeFrom: 2, gradeTo: 3 }), campusId: secondCampus.id })).status,
    404,
  );
  assert.equal((await post(adminCookie, offer(otherProgramme, { gradeFrom: 2, gradeTo: 3 }))).status, 404);
  assert.equal((await post(adminCookie, { ...offer(q), programmeId: "missing" })).status, 404);
  const campusAdminCookie = await cookieFor(campusAdmin);
  assert.equal((await post(campusAdminCookie, offer(q, { gradeFrom: 2, gradeTo: 3 }))).status, 200);
  assert.equal((await post(campusAdminCookie, clear(q))).status, 200);
  assert.equal((await get(teacherCookie, "?view=catalog")).status, 403);
  assert.equal((await rowOf(q)).gradeFrom, null);
});

test("the database rejects inconsistent offerings", async () => {
  const where = {
    campusId_programmeId_academicYearId: { campusId: campus.id, programmeId: q.id, academicYearId: year.id },
  };
  const bad = (data) => assert.rejects(prisma.campusProgramme.update({ where, data }));
  await bad({ gradeFrom: 0, gradeTo: 5 });
  await bad({ gradeFrom: 4, gradeTo: 3 });
  await bad({ gradeFrom: 2, gradeTo: null });
  await assert.rejects(prisma.campusProgramme.update({ where, data: { programmeId: otherProgramme.id } }));
  assert.equal((await rowOf(q)).gradeFrom, null);
});

test("a later change of the school range never leaves the campus offering grades the programme lost", async () => {
  const cookie = await cookieFor(admin);
  assert.equal((await post(cookie, offer(q, { gradeFrom: 2, gradeTo: 5 }))).status, 200);
  await prisma.programme.update({ where: { id: q.id }, data: { gradeFrom: 1, gradeTo: 3 } });
  try {
    const { offered } = await entry(cookie, q);
    assert.deepEqual([offered.gradeFrom, offered.gradeTo], [2, 3]);
    await prisma.programme.update({ where: { id: q.id }, data: { gradeFrom: 7, gradeTo: 9 } });
    assert.equal((await entry(cookie, q)).offered, undefined);
  } finally {
    await prisma.programme.update({ where: { id: q.id }, data: { gradeFrom: 1, gradeTo: 6 } });
  }
  assert.equal((await post(cookie, clear(q))).status, 200, "clearing only widens an offering, so nothing can block it");
  assert.equal((await rowOf(q)).gradeFrom, null);
});

test("a future-year override does not change the current year, and disabled programmes remain identifiable", async () => {
  const cookie = await cookieFor(admin);
  const off = await post(cookie, offer(q, { academicYearId: futureYear.id, active: false }));
  assert.equal(off.status, 200);
  assert.equal((await entry(cookie, q)).offering.offered, true);
  const future = await entry(cookie, q, futureYear.id);
  assert.equal(future.offering.offered, false);
  assert.ok(future.programmes.some((programme) => programme.id === q.id && programme.name === q.name));
  assert.equal((await post(cookie, clear(q, futureYear.id))).status, 200);
});

test("enrollment and section grade checks use the selected academic year", async () => {
  const cookie = await cookieFor(admin);
  const enrollment = {
    action: "create-year-enrollment",
    campusId: campus.id,
    studentId: student.id,
    programmeId: p.id,
    gradeId: grades[2].id,
    homeroomId: homeroom.id,
  };
  assert.equal((await post(cookie, offer(p, { academicYearId: futureYear.id, active: false }))).status, 200);
  assert.equal(
    (
      await post(cookie, {
        ...enrollment,
        academicYearId: futureYear.id,
        startDate: futureYear.startDate.toISOString(),
      })
    ).status,
    400,
  );
  assert.equal(
    (await post(cookie, { ...enrollment, academicYearId: year.id, startDate: new Date().toISOString() })).status,
    201,
  );
  assert.equal((await post(cookie, offer(p, { academicYearId: futureYear.id, gradeFrom: 4, gradeTo: 6 }))).status, 200);
  assert.equal(
    (
      await post(cookie, {
        ...enrollment,
        academicYearId: futureYear.id,
        startDate: futureYear.startDate.toISOString(),
      })
    ).status,
    400,
  );
  assert.equal((await post(cookie, clear(p, futureYear.id))).status, 200);
});

test("clearing an override remains possible while the school programme is inactive", async () => {
  const cookie = await cookieFor(admin);
  await prisma.programme.update({ where: { id: q.id }, data: { active: false } });
  assert.equal((await rowOf(q)).schoolActive, false);
  assert.equal((await rowOf(q, pastYear.id)).schoolActive, true);
  assert.equal((await post(cookie, clear(q))).status, 200);
  await prisma.programme.update({ where: { id: q.id }, data: { active: true } });
  assert.equal((await rowOf(q)).schoolActive, true);
});

test("completed years stay fixed when the school changes, and cannot be reopened by extending the year", async () => {
  const cookie = await cookieFor(admin);
  const before = await rowOf(q, pastYear.id);
  assert.equal(before.schoolGradeTo, 6);
  assert.equal((await post(cookie, offer(q, { academicYearId: pastYear.id, active: false }))).status, 409);
  await prisma.programme.update({ where: { id: q.id }, data: { gradeTo: 4 } });
  assert.equal((await rowOf(q, futureYear.id)).schoolGradeTo, 4);
  assert.equal((await rowOf(q, pastYear.id)).schoolGradeTo, 6);
  assert.equal((await entry(cookie, q, pastYear.id)).offering.locked, true);
  await assert.rejects(
    prisma.campusProgramme.update({
      where: {
        campusId_programmeId_academicYearId: { campusId: campus.id, programmeId: q.id, academicYearId: pastYear.id },
      },
      data: { academicYearId: futureYear.id },
    }),
  );
  await assert.rejects(prisma.academicYear.update({ where: { id: pastYear.id }, data: { programmeId: q.id } }));
  await prisma.academicYear.update({ where: { id: pastYear.id }, data: { endDate: new Date(now + 30 * 86_400_000) } });
  assert.equal((await rowOf(q, pastYear.id)).locked, true);
  assert.equal((await prisma.academicYear.findUniqueOrThrow({ where: { id: pastYear.id } })).offeringsLocked, true);
  assert.equal((await post(cookie, offer(q, { academicYearId: pastYear.id, active: false }))).status, 409);
  await assert.rejects(
    prisma.campusProgramme.update({
      where: {
        campusId_programmeId_academicYearId: { campusId: campus.id, programmeId: q.id, academicYearId: pastYear.id },
      },
      data: { active: false },
    }),
  );
  await prisma.programme.update({ where: { id: q.id }, data: { gradeTo: 6 } });
  assert.equal((await rowOf(q, pastYear.id)).schoolGradeTo, 6);
  const late = await prisma.programme.create({
    data: { curriculumId: p.curriculumId, code: "LATE", name: "Late", gradeFrom: 1, gradeTo: 6 },
  });
  assert.equal(await rowOf(late, pastYear.id), null, "a new programme cannot be added to a reopened year");
  await prisma.academicYear.update({ where: { id: pastYear.id }, data: { offeringsLocked: false } });
  assert.equal((await prisma.academicYear.findUniqueOrThrow({ where: { id: pastYear.id } })).offeringsLocked, true);
});

test("concurrent disable and section creation cannot both succeed", async () => {
  const cookie = await cookieFor(admin);
  const race = await prisma.programme.create({
    data: { curriculumId: p.curriculumId, code: "RACE", name: "Race", gradeFrom: 1, gradeTo: 6 },
  });
  const raceSubject = await prisma.subject.create({
    data: { campusId: campus.id, programmeId: race.id, name: "Race subject" },
  });
  const [disable, section] = await Promise.all([
    post(cookie, offer(race, { academicYearId: futureYear.id, active: false })),
    post(cookie, {
      action: "create-section",
      campusId: campus.id,
      programmeId: race.id,
      academicYearId: futureYear.id,
      subjectId: raceSubject.id,
      name: "Race section",
    }),
  ]);
  assert.ok(disable.status === 200 || section.status === 201, `statuses: ${disable.status}, ${section.status}`);
  assert.ok(!(disable.status === 200 && section.status === 201), "a disabled year cannot acquire a section");
});

test("concurrent campus and year creation materializes the matching offering", async () => {
  const raceSchool = await prisma.school.create({ data: { name: "Concurrent setup" } });
  const curriculum = await prisma.curriculum.create({ data: { schoolId: raceSchool.id, code: "R", name: "Race" } });
  const programme = await prisma.programme.create({
    data: { curriculumId: curriculum.id, code: "R", name: "Race", gradeFrom: 1, gradeTo: 6 },
  });
  for (let i = 0; i < 3; i++) {
    const [newCampus, newYear] = await Promise.all([
      prisma.campus.create({ data: { schoolId: raceSchool.id, code: `C${i}`, name: `Campus ${i}` } }),
      prisma.academicYear.create({
        data: {
          schoolId: raceSchool.id,
          name: `Year ${i}`,
          startDate: new Date(now + 365 * 86_400_000),
          endDate: new Date(now + 730 * 86_400_000),
        },
      }),
    ]);
    assert.ok(
      await prisma.campusProgramme.findUnique({
        where: {
          campusId_programmeId_academicYearId: {
            campusId: newCampus.id,
            programmeId: programme.id,
            academicYearId: newYear.id,
          },
        },
      }),
    );
  }
});
