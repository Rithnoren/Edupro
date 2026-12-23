import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { SignJWT } from "jose";
import { execFileSync } from "node:child_process";

const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
if (!/^edupro_academic_test_[a-f0-9]{12}$/.test(database)) throw new Error("Use a dedicated academic test database.");
const base = process.env.BASE ?? "http://127.0.0.1:31767";
const prisma = new PrismaClient();
const now = Date.now();
const at = (day) => new Date(now - (4 - Number(day)) * 86_400_000).toISOString();
const email = (role) => `${role}-${now}@test.invalid`;
let school,
  campus,
  admin,
  teacher,
  student,
  parent,
  outsider,
  year,
  programme,
  subject,
  grade,
  homeroom,
  destination,
  sectionId;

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
  return `edupro_session=${token}; edupro_campus=all`;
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

async function postAction(path, cookie, html, marker, values, expectError = false) {
  const end = html.indexOf(`name="${marker}"`);
  assert.notEqual(end, -1, `Missing ${marker}`);
  const start = html.lastIndexOf("<form", end);
  const data = new FormData();
  for (const [tag, name] of html.slice(start, end).matchAll(/<input[^>]*name="(\$ACTION_[^"]+)"[^>]*>/g)) {
    const raw = tag.match(/value="([^"]*)"/)?.[1] ?? "";
    data.set(
      name,
      raw
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&"),
    );
  }
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  const response = await fetch(base + path, { method: "POST", headers: { cookie }, body: data, redirect: "manual" });
  assert.equal(response.status, expectError === "denied" ? 307 : 303);
  if (expectError === "either" || expectError === "denied") return response;
  if (expectError) assert.match(response.headers.get("location") ?? "", /error=/);
  else assert.doesNotMatch(response.headers.get("location") ?? "", /error=/);
  return response;
}

before(async () => {
  school = await prisma.school.create({ data: { name: "Test School" } });
  campus = await prisma.campus.create({ data: { schoolId: school.id, name: "Campus", code: "C" } });
  const otherSchool = await prisma.school.create({ data: { name: "Other School" } });
  const otherCampus = await prisma.campus.create({ data: { schoolId: otherSchool.id, name: "Other", code: "O" } });
  admin = await prisma.user.create({
    data: { schoolId: school.id, name: "Admin", email: email("admin"), passwordHash: "x", role: "SUPER_ADMIN" },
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
  const curriculum = await prisma.curriculum.create({ data: { schoolId: school.id, code: "IB", name: "IB" } });
  programme = await prisma.programme.create({
    data: { curriculumId: curriculum.id, code: "P", name: "Programme", gradeFrom: 1, gradeTo: 5 },
  });
  year = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: "Test year",
      startDate: new Date(now - 7 * 86_400_000),
      endDate: new Date(now + 365 * 86_400_000),
    },
  });
  grade = await prisma.grade.create({ data: { campusId: campus.id, name: "Year 1", level: 1 } });
  homeroom = await prisma.class.create({
    data: { campusId: campus.id, gradeId: grade.id, name: "Homeroom", programmeId: programme.id },
  });
  const destinationCampus = await prisma.campus.create({
    data: { schoolId: school.id, name: "Destination", code: "D" },
  });
  const destinationGrade = await prisma.grade.create({
    data: { campusId: destinationCampus.id, name: "Year 1", level: 1 },
  });
  destination = await prisma.class.create({
    data: { campusId: destinationCampus.id, gradeId: destinationGrade.id, name: "Destination class" },
  });
  subject = await prisma.subject.create({ data: { campusId: campus.id, programmeId: programme.id, name: "Maths" } });
  const parentUser = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      name: "Parent",
      email: email("parent"),
      passwordHash: "x",
      role: "PARENT",
    },
  });
  parent = await prisma.parent.create({
    data: { userId: parentUser.id, campusId: campus.id },
    include: { user: true },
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
    data: {
      userId: studentUser.id,
      campusId: campus.id,
      gradeId: grade.id,
      classId: homeroom.id,
      parentId: parent.id,
      code: "S1",
    },
    include: { user: true },
  });
});

after(async () => prisma.$disconnect());

test("academic operations validate scope, membership and visibility", async () => {
  const adminCookie = await cookieFor(admin);
  const teacherCookie = await cookieFor(teacher.user, teacher.id);
  const studentCookie = await cookieFor(student.user, student.id);
  const parentCookie = await cookieFor(parent.user, parent.id);
  const outsiderCookie = await cookieFor(outsider);
  const sectionInput = {
    action: "create-section",
    campusId: campus.id,
    academicYearId: year.id,
    programmeId: programme.id,
    subjectId: subject.id,
    name: "Maths A",
  };
  assert.equal((await get(studentCookie, "?view=catalog")).status, 403);
  assert.ok((await get(adminCookie, "?view=catalog")).data.subjects.some((item) => item.id === subject.id));
  assert.equal((await post(outsiderCookie, sectionInput)).status, 404);
  assert.equal((await post(adminCookie, sectionInput, "http://other.invalid")).status, 403);
  assert.equal((await post(studentCookie, sectionInput)).status, 403);
  await prisma.subject.update({ where: { id: subject.id }, data: { active: false } });
  assert.equal((await post(adminCookie, { ...sectionInput, name: "Retired subject" })).status, 400);
  await prisma.subject.update({ where: { id: subject.id }, data: { active: true } });
  const section = await post(adminCookie, sectionInput);
  assert.equal(section.status, 201);
  sectionId = section.data.id;
  assert.equal((await get(studentCookie, `?sectionId=${sectionId}`)).status, 404);
  assert.equal((await post(teacherCookie, { action: "create-unit", sectionId, title: "Not assigned" })).status, 403);
  assert.equal(
    (await post(adminCookie, { action: "enroll-student", sectionId, studentId: student.id, joinedAt: at("02") }))
      .status,
    400,
  );
  const yearResult = await post(adminCookie, {
    action: "create-year-enrollment",
    campusId: campus.id,
    studentId: student.id,
    academicYearId: year.id,
    programmeId: programme.id,
    gradeId: grade.id,
    homeroomId: homeroom.id,
    startDate: at("01"),
  });
  assert.equal(yearResult.status, 201);
  const otherHomeroom = await prisma.class.create({
    data: { campusId: campus.id, gradeId: grade.id, name: "Other homeroom" },
  });
  const editPath = `/students/${student.id}/edit`;
  const editHtml = await (await fetch(base + editPath, { headers: { cookie: adminCookie } })).text();
  await postAction(
    editPath,
    adminCookie,
    editHtml,
    "classId",
    {
      name: student.user.name,
      email: student.user.email,
      code: student.code,
      sex: "OTHER",
      classId: otherHomeroom.id,
    },
    true,
  );
  assert.equal((await prisma.student.findUniqueOrThrow({ where: { id: student.id } })).classId, homeroom.id);
  assert.equal(
    (await post(adminCookie, { action: "enroll-student", sectionId, studentId: student.id, joinedAt: at("02") }))
      .status,
    201,
  );
  assert.equal(
    (await post(adminCookie, { action: "enroll-student", sectionId, studentId: student.id, joinedAt: at("03") }))
      .status,
    409,
  );
  const secondUser = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      name: "Second student",
      email: email("student2"),
      passwordHash: "x",
      role: "STUDENT",
    },
  });
  const secondStudent = await prisma.student.create({
    data: { userId: secondUser.id, campusId: campus.id, gradeId: grade.id, classId: homeroom.id, code: "S2" },
  });
  assert.equal(
    (
      await post(adminCookie, {
        action: "create-year-enrollment",
        campusId: campus.id,
        studentId: secondStudent.id,
        academicYearId: year.id,
        programmeId: programme.id,
        gradeId: grade.id,
        homeroomId: homeroom.id,
        startDate: at("01"),
      })
    ).status,
    201,
  );
  const concurrent = await Promise.all(
    [0, 1].map(() =>
      post(adminCookie, {
        action: "enroll-student",
        sectionId,
        studentId: secondStudent.id,
        joinedAt: at("02"),
      }),
    ),
  );
  assert.deepEqual(concurrent.map((item) => item.status).sort(), [201, 409]);
  assert.equal(await prisma.sectionEnrollment.count({ where: { sectionId, studentId: secondStudent.id } }), 1);
  assert.equal(
    (await post(adminCookie, { action: "assign-teacher", sectionId, teacherId: teacher.id, startDate: at("01") }))
      .status,
    201,
  );
  const unit = await post(teacherCookie, { action: "create-unit", sectionId, title: "Unit A" });
  assert.equal(unit.status, 201);
  const lesson = await post(teacherCookie, {
    action: "create-lesson",
    sectionId,
    unitId: unit.data.id,
    title: "Lesson",
    startsAt: null,
    endsAt: null,
  });
  assert.equal(lesson.status, 201);
  const task = {
    action: "create-task",
    sectionId,
    unitId: unit.data.id,
    teachingLessonId: lesson.data.id,
    academicTermId: null,
    title: "Private task",
    type: "HOMEWORK",
    maxScore: 100,
    dueAt: null,
    published: false,
  };
  assert.equal((await post(teacherCookie, task)).status, 201);
  const published = await post(teacherCookie, { ...task, title: "Public task", published: true });
  assert.equal(published.status, 201);
  const day = (offset) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
  const term = await prisma.academicTerm.create({
    data: {
      academicYearId: year.id,
      name: "Term",
      startDate: new Date(`${day(-6)}T00:00:00Z`),
      endDate: new Date(`${day(6)}T00:00:00Z`),
    },
  });
  assert.equal(
    (
      await post(teacherCookie, {
        ...task,
        action: "update-task",
        taskId: published.data.id,
        title: "Public task",
        published: true,
        academicTermId: term.id,
        dueAt: new Date().toISOString(),
      })
    ).status,
    200,
  );
  const future = new Date(now + 60 * 86_400_000);
  assert.equal(
    (
      await post(teacherCookie, {
        action: "create-lesson",
        sectionId,
        unitId: unit.data.id,
        title: "Future",
        startsAt: future.toISOString(),
        endsAt: new Date(future.getTime() + 3_600_000).toISOString(),
      })
    ).status,
    201,
  );
  const calendar = await (await fetch(`${base}/admin/academic-calendar`, { headers: { cookie: adminCookie } })).text();
  await postAction(
    "/admin/academic-calendar",
    adminCookie,
    calendar,
    `edit_year_${year.id}`,
    { name: "Short year", startDate: day(-7), endDate: day(30) },
    true,
  );
  await postAction(
    "/admin/academic-calendar",
    adminCookie,
    calendar,
    `edit_term_${term.id}`,
    { name: "Short term", startDate: day(1), endDate: day(6) },
    true,
  );
  const studentView = await get(studentCookie, `?sectionId=${sectionId}`);
  assert.equal(studentView.status, 200);
  assert.deepEqual(
    studentView.data.tasks.map((item) => item.title),
    ["Public task"],
  );
  assert.equal(studentView.data.enrollments, undefined);
  assert.equal((await get(parentCookie, `?sectionId=${sectionId}`)).status, 200);
  assert.equal((await get(outsiderCookie, `?sectionId=${sectionId}`)).status, 404);
  assert.equal((await get(parentCookie, `?studentId=${student.id}`)).data.length, 1);
  assert.equal(
    (await post(studentCookie, { action: "submit-task", sectionId, taskId: published.data.id, content: "My work" }))
      .status,
    200,
  );
  assert.equal(
    (
      await post(teacherCookie, {
        action: "record-score",
        sectionId,
        taskId: published.data.id,
        studentId: student.id,
        score: 101,
        comment: null,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post(teacherCookie, {
        action: "record-score",
        sectionId,
        taskId: published.data.id,
        studentId: student.id,
        score: 80,
        comment: "Good work",
      })
    ).status,
    200,
  );
  const attendanceDate = new Date().toISOString().slice(0, 10);
  assert.equal(
    (
      await post(teacherCookie, {
        action: "record-attendance",
        sectionId,
        studentId: student.id,
        teachingLessonId: lesson.data.id,
        date: attendanceDate,
        period: "P1",
        status: "PRESENT",
        note: "Staff only",
      })
    ).status,
    200,
  );
  const attendance = await get(parentCookie, `?studentId=${student.id}&view=attendance`);
  assert.equal(attendance.data[0].status, "PRESENT");
  assert.equal(attendance.data[0].note, undefined);
  assert.equal(
    (await post(studentCookie, { action: "submit-task", sectionId, taskId: published.data.id, content: "Changed" }))
      .status,
    409,
  );
  const submissions = await get(parentCookie, `?studentId=${student.id}&view=submissions`);
  assert.equal(submissions.status, 200);
  assert.equal(submissions.data[0].score, 80);
  assert.equal(submissions.data[0].gradeSnapshot.maxScore, 100);
  assert.equal(
    (
      await post(adminCookie, {
        action: "end-year-enrollment",
        enrollmentId: yearResult.data.id,
        endDate: at("03"),
        status: "WITHDRAWN",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post(adminCookie, {
        action: "end-year-enrollment",
        enrollmentId: yearResult.data.id,
        endDate: new Date().toISOString(),
        status: "WITHDRAWN",
      })
    ).status,
    200,
  );
  assert.equal((await get(studentCookie, `?sectionId=${sectionId}`)).status, 404);
  assert.equal((await get(parentCookie, `?studentId=${student.id}&view=submissions`)).data.length, 1);
  assert.equal((await get(parentCookie, `?studentId=${student.id}&view=sections`)).data.length, 1);
});

test("year-group order changes preserve linked programme ranges", async () => {
  const cookie = (await cookieFor(admin)).replace("edupro_campus=all", `edupro_campus=${campus.id}`);
  const path = "/admin/grades-levels";
  const html = await (await fetch(base + path, { headers: { cookie } })).text();
  await postAction(path, cookie, html, "level", { name: grade.name, level: "" }, true);
  await postAction(path, cookie, html, "level", { name: grade.name, level: "6" }, true);
  assert.equal((await prisma.grade.findUniqueOrThrow({ where: { id: grade.id } })).level, 1);
  await postAction(path, cookie, html, "level", { name: grade.name, level: "4" });
  assert.equal((await prisma.grade.findUniqueOrThrow({ where: { id: grade.id } })).level, 4);
  await postAction(path, cookie, html, "level", { name: grade.name, level: "1" });
});

test("year-end access expires but student and parent history remains available", async () => {
  const adminCookie = await cookieFor(admin);
  const teacherCookie = await cookieFor(teacher.user, teacher.id);
  const studentCookie = await cookieFor(student.user, student.id);
  const parentCookie = await cookieFor(parent.user, parent.id);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const yesterday = new Date(today.getTime() - 86_400_000);
  const start = new Date(today.getTime() - 30 * 86_400_000);
  async function sectionFor(endDate, name) {
    const oldYear = await prisma.academicYear.create({
      data: {
        schoolId: school.id,
        name,
        startDate: start,
        endDate,
      },
    });
    const section = await prisma.subjectSection.create({
      data: {
        campusId: campus.id,
        academicYearId: oldYear.id,
        programmeId: programme.id,
        subjectId: subject.id,
        name,
      },
    });
    await prisma.studentYearEnrollment.create({
      data: {
        campusId: campus.id,
        studentId: student.id,
        academicYearId: oldYear.id,
        programmeId: programme.id,
        gradeId: grade.id,
        homeroomId: homeroom.id,
        startDate: start,
      },
    });
    await prisma.sectionEnrollment.create({ data: { sectionId: section.id, studentId: student.id, joinedAt: start } });
    await prisma.sectionTeacher.create({ data: { sectionId: section.id, teacherId: teacher.id, startDate: start } });
    return section;
  }
  const expired = await sectionFor(yesterday, "Expired class");
  assert.equal((await get(adminCookie, `?sectionId=${expired.id}`)).status, 200);
  for (const cookie of [teacherCookie, studentCookie, parentCookie]) {
    assert.equal((await get(cookie, `?sectionId=${expired.id}`)).status, 404);
    assert.ok(!(await get(cookie)).data.some((item) => item.id === expired.id));
  }
  assert.equal(
    (await post(teacherCookie, { action: "create-unit", sectionId: expired.id, title: "Not allowed" })).status,
    403,
  );
  assert.ok(
    (await get(parentCookie, `?studentId=${student.id}&view=sections`)).data.some(
      (item) => item.section.id === expired.id,
    ),
  );
  const finalDay = await sectionFor(today, "Final-day class");
  for (const cookie of [teacherCookie, studentCookie, parentCookie]) {
    assert.equal((await get(cookie, `?sectionId=${finalDay.id}`)).status, 200);
  }
  assert.equal(
    (await post(teacherCookie, { action: "create-unit", sectionId: finalDay.id, title: "Still active" })).status,
    201,
  );
});

test("programme and class grade selections support mixed grades without invalidating active students", async () => {
  const cookie = await cookieFor(admin);
  const outsiderCookie = await cookieFor(outsider);
  const grade2 = await prisma.grade.create({ data: { campusId: campus.id, name: "Year 2", level: 2 } });
  const grade3 = await prisma.grade.create({ data: { campusId: campus.id, name: "Year 3", level: 3 } });
  async function enrolledStudent(group, suffix) {
    const room = await prisma.class.create({
      data: { campusId: campus.id, gradeId: group.id, name: `Room ${suffix}` },
    });
    const user = await prisma.user.create({
      data: {
        schoolId: school.id,
        campusId: campus.id,
        name: suffix,
        email: email(suffix),
        passwordHash: "x",
        role: "STUDENT",
      },
    });
    const pupil = await prisma.student.create({
      data: { userId: user.id, campusId: campus.id, gradeId: group.id, classId: room.id, code: suffix },
    });
    const enrollment = await post(cookie, {
      action: "create-year-enrollment",
      campusId: campus.id,
      studentId: pupil.id,
      academicYearId: year.id,
      programmeId: programme.id,
      gradeId: group.id,
      homeroomId: room.id,
      startDate: at("01"),
    });
    assert.equal(enrollment.status, 201);
    return { pupil, room, enrollment: enrollment.data };
  }
  const first = await enrolledStudent(grade, "S-grade-1");
  const second = await enrolledStudent(grade2, "S-grade-2");
  const third = await enrolledStudent(grade3, "S-grade-3");
  const section = await post(cookie, {
    action: "create-section",
    campusId: campus.id,
    academicYearId: year.id,
    programmeId: programme.id,
    subjectId: subject.id,
    name: "Mixed grade section",
  });
  assert.equal(section.status, 201);
  const sectionId = section.data.id;
  const programmeInput = { action: "set-programme-grades", campusId: campus.id, programmeId: programme.id };
  const sectionInput = { action: "set-section-grades", sectionId };
  assert.equal((await post(outsiderCookie, { ...programmeInput, gradeIds: [grade.id] })).status, 404);
  assert.equal((await post(cookie, { ...sectionInput, gradeIds: [grade.id, grade2.id, grade2.id] })).status, 400);
  assert.equal((await post(cookie, { ...sectionInput, gradeIds: [grade.id, grade2.id] })).status, 200);
  assert.deepEqual(
    (await get(cookie, `?sectionId=${sectionId}`)).data.grades.map((item) => item.grade.id).sort(),
    [grade.id, grade2.id].sort(),
  );
  assert.equal(
    (await post(cookie, { action: "enroll-student", sectionId, studentId: third.pupil.id, joinedAt: at("02") })).status,
    400,
  );
  assert.equal(
    (await post(cookie, { action: "enroll-student", sectionId, studentId: first.pupil.id, joinedAt: at("02") })).status,
    201,
  );
  assert.equal(
    (await post(cookie, { action: "enroll-student", sectionId, studentId: second.pupil.id, joinedAt: at("02") }))
      .status,
    201,
  );
  assert.equal((await post(cookie, { ...sectionInput, gradeIds: [grade.id] })).status, 409);
  assert.equal((await post(cookie, { ...programmeInput, gradeIds: [grade.id, grade2.id] })).status, 409);
  assert.equal(await prisma.programmeGrade.count({ where: { programmeId: programme.id, campusId: campus.id } }), 0);
  assert.equal(
    (
      await post(cookie, {
        action: "end-year-enrollment",
        enrollmentId: third.enrollment.id,
        endDate: new Date().toISOString(),
        status: "WITHDRAWN",
      })
    ).status,
    200,
  );
  assert.equal((await post(cookie, { ...programmeInput, gradeIds: [grade.id, grade2.id] })).status, 200);
  assert.equal((await post(cookie, { ...programmeInput, gradeIds: [grade.id] })).status, 409);
  assert.deepEqual(
    (await get(cookie, "?view=catalog")).data.programmeGrades
      .filter((item) => item.programmeId === programme.id && item.campusId === campus.id)
      .map((item) => item.gradeId)
      .sort(),
    [grade.id, grade2.id].sort(),
  );
  assert.equal((await post(cookie, { ...sectionInput, gradeIds: [grade3.id] })).status, 400);
  const next = new Date(Date.now() + 1_000).toISOString();
  const thirdYear = {
    action: "create-year-enrollment",
    campusId: campus.id,
    studentId: third.pupil.id,
    academicYearId: year.id,
    programmeId: programme.id,
    gradeId: grade3.id,
    homeroomId: third.room.id,
    startDate: next,
  };
  assert.equal((await post(cookie, thirdYear)).status, 400);
  await assert.rejects(
    prisma.sectionGrade.create({
      data: {
        sectionId,
        campusId: campus.id,
        gradeId: destination.gradeId,
      },
    }),
    { code: "P2003" },
  );
  await assert.rejects(
    prisma.programmeGrade.create({
      data: {
        programmeId: programme.id,
        campusId: campus.id,
        gradeId: destination.gradeId,
      },
    }),
    { code: "P2003" },
  );
  assert.equal((await post(cookie, { ...sectionInput, gradeIds: [] })).status, 200);
  assert.equal((await post(cookie, { ...programmeInput, gradeIds: [] })).status, 200);
  assert.equal((await post(cookie, thirdYear)).status, 201);
  assert.equal(
    (await post(cookie, { action: "enroll-student", sectionId, studentId: third.pupil.id, joinedAt: next })).status,
    201,
  );
});

test("concurrent programme configuration and student enrollment cannot violate grade restrictions", async () => {
  const cookie = await cookieFor(admin);
  const curriculum = await prisma.curriculum.create({
    data: { schoolId: school.id, code: "OTHER", name: "Other curriculum" },
  });
  const otherProgramme = await prisma.programme.create({
    data: { curriculumId: curriculum.id, code: "OTHER", name: "Other programme", gradeFrom: 1, gradeTo: 5 },
  });
  const grade2 = await prisma.grade.findFirstOrThrow({ where: { campusId: campus.id, level: 2 } });
  const room = await prisma.class.create({
    data: { campusId: campus.id, gradeId: grade2.id, name: "Concurrent room" },
  });
  const user = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      name: "Concurrent student",
      email: email("concurrent"),
      passwordHash: "x",
      role: "STUDENT",
    },
  });
  const pupil = await prisma.student.create({
    data: { userId: user.id, campusId: campus.id, gradeId: grade2.id, classId: room.id, code: "S-concurrent" },
  });
  const [mapping, enrollment] = await Promise.all([
    post(cookie, {
      action: "set-programme-grades",
      campusId: campus.id,
      programmeId: otherProgramme.id,
      gradeIds: [grade.id],
    }),
    post(cookie, {
      action: "create-year-enrollment",
      campusId: campus.id,
      studentId: pupil.id,
      academicYearId: year.id,
      programmeId: otherProgramme.id,
      gradeId: grade2.id,
      homeroomId: room.id,
      startDate: at("01"),
    }),
  ]);
  assert.ok(mapping.status === 200 || enrollment.status === 201);
  assert.ok(!(mapping.status === 200 && enrollment.status === 201));
  assert.ok([200, 409].includes(mapping.status));
  assert.ok([201, 400, 409].includes(enrollment.status));
});

test("concurrent class grade configuration and student enrollment cannot conflict", async () => {
  const cookie = await cookieFor(admin);
  const pupil = await prisma.student.findFirstOrThrow({ where: { campusId: campus.id, code: "S-grade-2" } });
  const section = await post(cookie, {
    action: "create-section",
    campusId: campus.id,
    academicYearId: year.id,
    programmeId: programme.id,
    subjectId: subject.id,
    name: "Concurrent class",
  });
  assert.equal(section.status, 201);
  const [mapping, enrollment] = await Promise.all([
    post(cookie, { action: "set-section-grades", sectionId: section.data.id, gradeIds: [grade.id] }),
    post(cookie, { action: "enroll-student", sectionId: section.data.id, studentId: pupil.id, joinedAt: at("02") }),
  ]);
  assert.ok(mapping.status === 200 || enrollment.status === 201);
  assert.ok(!(mapping.status === 200 && enrollment.status === 201));
  assert.ok([200, 409].includes(mapping.status));
  assert.ok([201, 400, 409].includes(enrollment.status));
});

test("legacy and academic permissions restrict staff, families and teachers to their relationships", async () => {
  const suffix = Date.now();
  async function user(role, name) {
    return prisma.user.create({
      data: {
        schoolId: school.id,
        campusId: campus.id,
        role,
        name,
        email: `${name.replaceAll(" ", "-")}-${suffix}@test.invalid`,
        passwordHash: "x",
      },
    });
  }
  const instructor = await prisma.teacher.create({
    data: {
      userId: (await user("TEACHER", "Scope Instructor")).id,
      campusId: campus.id,
      code: `T-${suffix}`,
    },
    include: { user: true },
  });
  const otherTeacher = await prisma.teacher.create({
    data: {
      userId: (await user("TEACHER", "Scope Other Teacher")).id,
      campusId: campus.id,
      code: `O-${suffix}`,
    },
  });
  const staffUser = await user("STAFF", "Scope Staff");
  const guardian = await prisma.parent.create({
    data: { userId: (await user("PARENT", "Scope Guardian")).id, campusId: campus.id },
    include: { user: true },
  });
  const roomA = await prisma.class.create({
    data: { campusId: campus.id, gradeId: grade.id, name: `Scope A ${suffix}` },
  });
  const roomB = await prisma.class.create({
    data: { campusId: campus.id, gradeId: grade.id, name: `Scope B ${suffix}` },
  });
  async function pupil(name, room, parentId) {
    return prisma.student.create({
      data: {
        userId: (await user("STUDENT", name)).id,
        campusId: campus.id,
        gradeId: grade.id,
        classId: room.id,
        code: `${name}-${suffix}`,
        parentId,
      },
      include: { user: true },
    });
  }
  const alice = await pupil("Scope Alice", roomA, guardian.id);
  const bob = await pupil("Scope Bob", roomB, null);
  const charlie = await pupil("Scope Charlie", roomB, guardian.id);
  const ownLesson = await prisma.lesson.create({
    data: {
      campusId: campus.id,
      classId: roomA.id,
      teacherId: instructor.id,
      subjectId: subject.id,
      name: "Scope Own Lesson",
      day: "MONDAY",
      startTime: "08:00",
      endTime: "09:00",
    },
  });
  const otherLesson = await prisma.lesson.create({
    data: {
      campusId: campus.id,
      classId: roomB.id,
      teacherId: otherTeacher.id,
      subjectId: subject.id,
      name: "Scope Other Lesson",
      day: "MONDAY",
      startTime: "09:00",
      endTime: "10:00",
    },
  });
  await prisma.attendance.createMany({
    data: [
      { campusId: campus.id, studentId: alice.id, lessonId: ownLesson.id, date: new Date(), present: true },
      { campusId: campus.id, studentId: bob.id, lessonId: otherLesson.id, date: new Date(), present: false },
    ],
  });
  const academicSection = await prisma.subjectSection.create({
    data: {
      campusId: campus.id,
      academicYearId: year.id,
      programmeId: programme.id,
      subjectId: subject.id,
      name: `Scope section ${suffix}`,
    },
  });
  await prisma.studentYearEnrollment.create({
    data: {
      campusId: campus.id,
      studentId: bob.id,
      academicYearId: year.id,
      programmeId: programme.id,
      gradeId: grade.id,
      homeroomId: roomB.id,
      startDate: new Date(now - 3 * 86_400_000),
    },
  });
  await prisma.sectionTeacher.create({
    data: { sectionId: academicSection.id, teacherId: instructor.id, startDate: new Date(now - 2 * 86_400_000) },
  });
  const membership = await prisma.sectionEnrollment.create({
    data: {
      sectionId: academicSection.id,
      studentId: bob.id,
      joinedAt: new Date(now - 86_400_000),
    },
  });
  await prisma.announcement.createMany({
    data: [
      { campusId: campus.id, classId: roomA.id, title: "Scope Notice A", description: "A", date: new Date() },
      { campusId: campus.id, classId: roomB.id, title: "Scope Notice B", description: "B", date: new Date() },
      { campusId: campus.id, classId: null, title: "Scope Notice Everyone", description: "All", date: new Date() },
    ],
  });
  const staffCookie = await cookieFor(staffUser);
  const teacherCookie = await cookieFor(instructor.user, instructor.id);
  const studentCookie = await cookieFor(alice.user, charlie.id);
  const parentCookie = await cookieFor(guardian.user, guardian.id);
  async function page(path, cookie) {
    return fetch(base + path, { headers: { cookie }, redirect: "manual" });
  }
  for (const path of ["/students", `/students/${alice.id}`, "/parents", "/results", "/attendance"]) {
    assert.equal((await page(path, staffCookie)).status, 307, path);
  }
  assert.equal((await get(staffCookie)).status, 403);
  const home = await (await page("/", staffCookie)).text();
  assert.doesNotMatch(home, /Search students|AttendanceChart|Scope Alice/);
  const roster = await (await page("/students?per=50", teacherCookie)).text();
  assert.match(roster, /Scope Alice/);
  assert.match(roster, /Scope Bob/);
  assert.doesNotMatch(roster, /Scope Charlie/);
  const parentDirectory = await (await page("/parents?per=50", teacherCookie)).text();
  assert.match(parentDirectory, /Scope Alice/);
  assert.doesNotMatch(parentDirectory, /Scope Charlie/);
  const attendancePage = await (await page("/attendance?per=50", teacherCookie)).text();
  assert.match(attendancePage, /Scope Alice/);
  assert.doesNotMatch(attendancePage, /Scope Bob/);
  const studentList = await (await page("/students?per=50", studentCookie)).text();
  assert.match(studentList, /Scope Alice/);
  assert.doesNotMatch(studentList, /Scope Charlie/);
  assert.equal((await page(`/students/${charlie.id}`, studentCookie)).status, 404);
  assert.equal((await get(studentCookie, `?studentId=${charlie.id}`)).status, 404);
  assert.equal((await get(studentCookie, `?studentId=${alice.id}`)).status, 200);
  assert.equal((await get(parentCookie, `?studentId=${bob.id}`)).status, 404);
  const notices = await (await page("/announcements?per=50", studentCookie)).text();
  assert.match(notices, /Scope Notice A/);
  assert.match(notices, /Scope Notice Everyone/);
  assert.doesNotMatch(notices, /Scope Notice B/);
  assert.equal((await get(teacherCookie, `?studentId=${bob.id}`)).status, 200);
  assert.deepEqual(
    (await get(teacherCookie, `?studentId=${bob.id}&view=sections`)).data.map((row) => row.section.id),
    [academicSection.id],
  );
  assert.equal((await get(teacherCookie, `?studentId=${charlie.id}`)).status, 404);
  const form = await (await page("/attendance/new", teacherCookie)).text();
  await postAction(
    "/attendance/new",
    teacherCookie,
    form,
    "studentId",
    {
      studentId: alice.id,
      lessonId: "",
      date: new Date().toISOString().slice(0, 10),
      present: "on",
    },
    true,
  );
  await postAction(
    "/attendance/new",
    teacherCookie,
    form,
    "studentId",
    {
      studentId: bob.id,
      lessonId: ownLesson.id,
      date: new Date().toISOString().slice(0, 10),
      present: "on",
    },
    true,
  );
  await prisma.sectionEnrollment.update({ where: { id: membership.id }, data: { leftAt: new Date() } });
  assert.equal((await get(teacherCookie, `?studentId=${bob.id}`)).status, 404);
});

test("multiple guardians share access, preserve legacy compatibility and reject cross-school links", async () => {
  const adminCookie = await cookieFor(admin);
  const firstParent = await cookieFor(parent.user, parent.id);
  const secondUser = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      role: "PARENT",
      name: "Second guardian",
      email: email("guardian2"),
      passwordHash: "x",
    },
  });
  const second = await prisma.parent.create({ data: { userId: secondUser.id, campusId: campus.id } });
  const secondCookie = await cookieFor(secondUser, second.id);
  const link = { action: "link-guardian", studentId: student.id, parentId: second.id };
  assert.equal((await get(secondCookie, `?studentId=${student.id}`)).status, 404);
  assert.equal((await post(firstParent, link)).status, 403);
  assert.equal((await post(adminCookie, link)).status, 200);
  assert.equal((await post(adminCookie, link)).status, 409);
  assert.equal((await get(secondCookie, `?studentId=${student.id}`)).status, 200);
  assert.equal((await get(secondCookie, `?studentId=${student.id}&view=submissions`)).data.length, 1);
  assert.equal((await get(secondCookie, `?studentId=${student.id}&view=guardians`)).status, 403);
  assert.deepEqual(
    new Set((await get(adminCookie, `?studentId=${student.id}&view=guardians`)).data.map((row) => row.parentId)),
    new Set([parent.id, second.id]),
  );
  const outsideUser = await prisma.user.create({
    data: {
      schoolId: outsider.schoolId,
      campusId: outsider.campusId,
      role: "PARENT",
      name: "Outside guardian",
      email: email("outsideguardian"),
      passwordHash: "x",
    },
  });
  const outside = await prisma.parent.create({ data: { userId: outsideUser.id, campusId: outsider.campusId } });
  assert.equal((await post(adminCookie, { ...link, parentId: outside.id })).status, 404);
  await assert.rejects(
    prisma.studentGuardian.create({
      data: {
        studentId: student.id,
        parentId: outside.id,
        studentUserId: student.userId,
        parentUserId: outside.userId,
        schoolId: school.id,
      },
    }),
  );
  await assert.rejects(
    prisma.studentGuardian.delete({ where: { studentId_parentId: { studentId: student.id, parentId: parent.id } } }),
  );
  assert.equal(
    (await post(adminCookie, { action: "unlink-guardian", studentId: student.id, parentId: parent.id })).status,
    200,
  );
  assert.equal((await prisma.student.findUniqueOrThrow({ where: { id: student.id } })).parentId, second.id);
  assert.equal((await get(firstParent, `?studentId=${student.id}`)).status, 404);
  assert.equal((await get(secondCookie, `?studentId=${student.id}`)).status, 200);
  assert.equal(
    (await post(adminCookie, { action: "link-guardian", studentId: student.id, parentId: parent.id })).status,
    200,
  );
  assert.equal(
    (await post(adminCookie, { action: "unlink-guardian", studentId: student.id, parentId: second.id })).status,
    200,
  );
  assert.equal((await prisma.student.findUniqueOrThrow({ where: { id: student.id } })).parentId, parent.id);
  assert.equal((await get(secondCookie, `?studentId=${student.id}`)).status, 404);
  const audit = await prisma.auditLog.findFirstOrThrow({
    where: {
      schoolId: school.id,
      action: "link-guardian",
      entityId: student.id,
      afterJson: { path: ["parentId"], equals: second.id },
    },
  });
  assert.deepEqual(audit.beforeJson, { parentId: second.id, linked: false });
  assert.deepEqual(audit.afterJson, { parentId: second.id, linked: true });
});

test("legacy student editing preserves extra guardians and protects cross-campus links", async () => {
  const branch = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      role: "CAMPUS_ADMIN",
      name: "Campus admin",
      email: email("branch"),
      passwordHash: "x",
    },
  });
  const remoteUser = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: destination.campusId,
      role: "PARENT",
      name: "Remote guardian",
      email: email("remote-guardian"),
      passwordHash: "x",
    },
  });
  const remote = await prisma.parent.create({ data: { userId: remoteUser.id, campusId: destination.campusId } });
  const childUser = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      role: "STUDENT",
      name: "Edit child",
      email: email("edit-child"),
      passwordHash: "x",
    },
  });
  const child = await prisma.student.create({
    data: {
      userId: childUser.id,
      campusId: campus.id,
      gradeId: grade.id,
      classId: homeroom.id,
      parentId: remote.id,
      code: "EDIT-CHILD",
    },
  });
  const adminCookie = await cookieFor(admin);
  const branchCookie = await cookieFor(branch);
  assert.equal(
    (await post(adminCookie, { action: "link-guardian", studentId: child.id, parentId: parent.id })).status,
    200,
  );
  assert.equal(
    (await post(branchCookie, { action: "unlink-guardian", studentId: child.id, parentId: remote.id })).status,
    403,
  );
  const path = `/students/${child.id}/edit`;
  const html = await (await fetch(base + path, { headers: { cookie: branchCookie } })).text();
  assert.ok(html.includes(`value="${remote.id}"`));
  const fields = { name: childUser.name, email: childUser.email, code: child.code, sex: "OTHER", classId: homeroom.id };
  await postAction(path, branchCookie, html, "classId", { ...fields, parentId: remote.id });
  await postAction(path, branchCookie, html, "classId", fields, true);
  assert.equal((await prisma.student.findUniqueOrThrow({ where: { id: child.id } })).parentId, remote.id);
  const adminHtml = await (await fetch(base + path, { headers: { cookie: adminCookie } })).text();
  await postAction(path, adminCookie, adminHtml, "classId", fields);
  assert.equal((await prisma.student.findUniqueOrThrow({ where: { id: child.id } })).parentId, null);
  assert.deepEqual(
    (await prisma.studentGuardian.findMany({ where: { studentId: child.id } })).map((row) => row.parentId),
    [parent.id],
  );
  await postAction(path, adminCookie, adminHtml, "classId", { ...fields, parentId: remote.id });
  assert.equal(await prisma.studentGuardian.count({ where: { studentId: child.id } }), 2);
});

test("school programme settings configure catalog entries and preserve inactive programme history", async () => {
  const cookie = await cookieFor(admin);
  const path = "/admin/settings/academic-functions";
  const html = await (await fetch(base + path, { headers: { cookie } })).text();
  function formContaining(text) {
    const position = html.indexOf(text);
    assert.notEqual(position, -1, `Missing ${text}`);
    return html.slice(html.lastIndexOf("<form", position), html.indexOf("</form>", position) + 7);
  }
  const cpForm = formContaining('value="IB CP"');
  await postAction(path, cookie, cpForm, "shortName", { shortName: "", name: "Career-related Programme" }, true);
  assert.equal(await prisma.programme.count({ where: { curriculumId: programme.curriculumId, code: "CP" } }), 0);
  await postAction(path, cookie, cpForm, "shortName", { shortName: "IB CP", name: "Career-related Programme" });
  const cp = await prisma.programme.findFirstOrThrow({ where: { curriculumId: programme.curriculumId, code: "CP" } });
  assert.equal(cp.active, true);
  assert.equal(cp.gradeFrom, 11);
  assert.equal(await prisma.gradeBoundary.count({ where: { programmeId: cp.id } }), 0);
  assert.ok(
    await prisma.auditLog.findFirst({
      where: { entity: "programmeSettings", entityId: cp.id, action: "create", schoolId: school.id },
    }),
  );

  const editForm = formContaining(">Programme</h3>");
  const foreignAdmin = await prisma.user.create({
    data: {
      schoolId: outsider.schoolId,
      role: "SUPER_ADMIN",
      name: "Foreign admin",
      email: email("foreign-admin"),
      passwordHash: "x",
    },
  });
  await postAction(
    path,
    await cookieFor(foreignAdmin),
    editForm,
    "shortName",
    { shortName: "FOREIGN", name: "Foreign change", active: "on" },
    true,
  );
  assert.equal((await prisma.programme.findUniqueOrThrow({ where: { id: programme.id } })).name, "Programme");
  await postAction(path, cookie, editForm, "shortName", { shortName: "TEST", name: "Updated Programme" });
  const updated = await prisma.programme.findUniqueOrThrow({ where: { id: programme.id } });
  assert.equal(updated.active, false);
  assert.equal(updated.name, "Updated Programme");
  assert.equal(updated.shortName, "TEST");
  assert.ok(
    await prisma.auditLog.findFirst({
      where: {
        entity: "programmeSettings",
        entityId: programme.id,
        action: "update",
        beforeJson: { path: ["active"], equals: true },
        afterJson: { path: ["active"], equals: false },
      },
    }),
  );
  assert.ok(!(await get(cookie, "?view=catalog")).data.programmes.some((item) => item.id === programme.id));
  const newSubjectPath = "/subjects/new";
  const newSubjectHtml = await (await fetch(base + newSubjectPath, { headers: { cookie } })).text();
  assert.ok(!newSubjectHtml.includes(`value="${programme.id}"`));
  await postAction(
    newSubjectPath,
    cookie,
    newSubjectHtml,
    "name",
    { campusId: campus.id, name: "Blocked subject", programmeId: programme.id },
    true,
  );
  const editSubjectPath = `/subjects/${subject.id}/edit`;
  const editSubjectHtml = await (await fetch(base + editSubjectPath, { headers: { cookie } })).text();
  assert.ok(editSubjectHtml.includes(`value="${programme.id}"`));
  await postAction(editSubjectPath, cookie, editSubjectHtml, "name", { name: subject.name, programmeId: programme.id });
  assert.notEqual(
    (
      await post(cookie, {
        action: "create-section",
        campusId: campus.id,
        academicYearId: year.id,
        programmeId: programme.id,
        subjectId: subject.id,
        name: "Inactive programme",
      })
    ).status,
    201,
  );
  assert.notEqual(
    (await post(cookie, { action: "enroll-student", sectionId, studentId: student.id, joinedAt: at("02") })).status,
    201,
  );
  const teacherCookie = await cookieFor(teacher.user, teacher.id);
  const denied = await fetch(base + path, { headers: { cookie: teacherCookie }, redirect: "manual" });
  assert.equal(denied.status, 307);
  assert.match(denied.headers.get("location") ?? "", /denied=1/);
  assert.equal(
    (await post(teacherCookie, { action: "create-unit", sectionId, title: "Existing class remains usable" })).status,
    201,
  );
  assert.equal((await prisma.subjectSection.findUniqueOrThrow({ where: { id: sectionId } })).programmeId, programme.id);
  await postAction(path, cookie, editForm, "shortName", { shortName: "TEST", name: "Updated Programme", active: "on" });
  assert.ok((await get(cookie, "?view=catalog")).data.programmes.some((item) => item.id === programme.id));
});

test("school settings navigation remains visible on academic settings pages", async () => {
  const cookie = await cookieFor(admin);
  for (const path of [
    "/admin/settings",
    "/admin/settings/school",
    "/admin/settings/academic-functions",
    "/admin/academic-calendar",
    "/admin/curricula",
  ]) {
    const response = await fetch(base + path, { headers: { cookie } });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /aria-label="School settings navigation"/);
  }
  const branch = await prisma.user.create({
    data: {
      schoolId: school.id,
      campusId: campus.id,
      role: "CAMPUS_ADMIN",
      name: "Navigation branch",
      email: email("navigation-branch"),
      passwordHash: "x",
    },
  });
  const branchPage = await fetch(`${base}/admin/curricula`, { headers: { cookie: await cookieFor(branch) } });
  assert.equal(branchPage.status, 200);
  assert.doesNotMatch(await branchPage.text(), /aria-label="School settings navigation"/);
});

test("academic calendar tabs follow enabled programme settings and retain inactive history", async () => {
  const cookie = await cookieFor(admin);
  const path = "/admin/academic-calendar";
  const settingsPath = "/admin/settings/academic-functions";
  const historical = await prisma.programme.create({
    data: {
      curriculumId: programme.curriculumId,
      code: "HISTORY",
      name: "Historical Tab Programme",
      shortName: "HISTORY",
      gradeFrom: 1,
      gradeTo: 5,
      active: true,
    },
  });
  const historicalYear = await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      programmeId: historical.id,
      name: "Historical Tab Year",
      startDate: year.startDate,
      endDate: year.endDate,
    },
  });
  const settings = await (await fetch(base + settingsPath, { headers: { cookie } })).text();
  const position = settings.indexOf('value="HISTORY"');
  assert.notEqual(position, -1);
  const form = settings.slice(settings.lastIndexOf("<form", position), settings.indexOf("</form>", position) + 7);
  async function calendar() {
    const response = await fetch(base + path, { headers: { cookie } });
    assert.equal(response.status, 200);
    const html = await response.text();
    const nav = html.match(/<nav aria-label="Programme calendars"[\s\S]*?<\/nav>/)?.[0];
    assert.ok(nav);
    return { html, nav };
  }
  assert.ok((await calendar()).nav.includes(`programme=${historical.id}`));
  await postAction(settingsPath, cookie, form, "shortName", { shortName: "HISTORY", name: "Historical Tab Programme" });
  let page = await calendar();
  assert.ok(!page.nav.includes(`programme=${historical.id}`));
  assert.match(page.html, /Inactive programme calendars/);
  assert.ok(page.html.includes(`programme=${historical.id}`));
  const history = await fetch(`${base}${path}?programme=${historical.id}`, { headers: { cookie } });
  assert.equal(history.status, 200);
  assert.match(await history.text(), /Historical Tab Year/);
  assert.ok(await prisma.academicYear.findUnique({ where: { id: historicalYear.id } }));
  await postAction(settingsPath, cookie, form, "shortName", {
    shortName: "HISTORY",
    name: "Historical Tab Programme",
    active: "on",
  });
  assert.ok((await calendar()).nav.includes(`programme=${historical.id}`));
  await prisma.curriculum.update({ where: { id: programme.curriculumId }, data: { active: false } });
  page = await calendar();
  assert.ok(!page.nav.includes(`programme=${historical.id}`));
  assert.ok(page.html.includes(`programme=${historical.id}`));
  await prisma.curriculum.update({ where: { id: programme.curriculumId }, data: { active: true } });
  assert.ok((await calendar()).nav.includes(`programme=${historical.id}`));
});

test("starting a year locks calendar dates and school-wide programme ranges with audited corrections", async () => {
  const lockSchool = await prisma.school.create({ data: { name: "Lock test school" } });
  const lockCampus = await prisma.campus.create({
    data: { schoolId: lockSchool.id, name: "Lock campus", code: "LOCK" },
  });
  const lockAdmin = await prisma.user.create({
    data: {
      schoolId: lockSchool.id,
      name: "Lock admin",
      email: email("lock-admin"),
      passwordHash: "x",
      role: "SUPER_ADMIN",
    },
  });
  const lockCurriculum = await prisma.curriculum.create({
    data: { schoolId: lockSchool.id, code: "LOCK", name: "Lock curriculum" },
  });
  const lockProgramme = await prisma.programme.create({
    data: {
      curriculumId: lockCurriculum.id,
      code: "LOCK",
      name: "Lock programme",
      shortName: "LOCK",
      gradeFrom: 1,
      gradeTo: 5,
    },
  });
  const grade = await prisma.grade.create({ data: { campusId: lockCampus.id, name: "Lock grade", level: 2 } });
  await prisma.class.create({
    data: { campusId: lockCampus.id, gradeId: grade.id, programmeId: lockProgramme.id, name: "Lock class" },
  });
  const lockYear = await prisma.academicYear.create({
    data: {
      schoolId: lockSchool.id,
      name: "Lock year",
      current: true,
      startDate: new Date("2040-01-01T00:00:00Z"),
      endDate: new Date("2040-12-31T00:00:00Z"),
    },
  });
  const term = await prisma.academicTerm.create({
    data: {
      academicYearId: lockYear.id,
      name: "Lock term",
      startDate: new Date("2040-01-01T00:00:00Z"),
      endDate: new Date("2040-03-31T00:00:00Z"),
    },
  });
  const cookie = await cookieFor(lockAdmin);
  const settingsPath = "/admin/settings/academic-functions",
    calendarPath = "/admin/academic-calendar";
  async function settingsForm() {
    const html = await (await fetch(base + settingsPath, { headers: { cookie } })).text();
    const position = html.indexOf('value="LOCK"');
    assert.notEqual(position, -1);
    return html.slice(html.lastIndexOf("<form", position), html.indexOf("</form>", position) + 7);
  }
  const gradeFields = { shortName: "LOCK", name: "Lock programme", active: "on", gradeFrom: "1", gradeTo: "7" };
  await postAction(settingsPath, cookie, await settingsForm(), "shortName", gradeFields);
  assert.equal((await prisma.programme.findUniqueOrThrow({ where: { id: lockProgramme.id } })).gradeTo, 7);
  await postAction(settingsPath, cookie, await settingsForm(), "shortName", { ...gradeFields, gradeFrom: "3" }, true);
  let html = await (await fetch(base + calendarPath, { headers: { cookie } })).text();
  await postAction(calendarPath, await cookieFor(admin), html, `start_${lockYear.id}`, { confirmStart: "on" }, true);
  assert.equal((await prisma.academicYear.findUniqueOrThrow({ where: { id: lockYear.id } })).startedAt, null);
  await postAction(calendarPath, cookie, html, `start_${lockYear.id}`, {}, true);
  await postAction(calendarPath, cookie, html, `start_${lockYear.id}`, { confirmStart: "on" });
  assert.ok((await prisma.academicYear.findUniqueOrThrow({ where: { id: lockYear.id } })).startedAt);
  assert.ok(
    await prisma.auditLog.findFirst({ where: { schoolId: lockSchool.id, entityId: lockYear.id, action: "start" } }),
  );
  await postAction(settingsPath, cookie, await settingsForm(), "shortName", { ...gradeFields, gradeTo: "8" }, true);
  await postAction(settingsPath, cookie, await settingsForm(), "shortName", { ...gradeFields, name: "Corrected name" });
  await postAction(settingsPath, cookie, await settingsForm(), "shortName", {
    ...gradeFields,
    gradeTo: "8",
    correction: "on",
    correctionReason: "Correct setup mistake",
  });
  assert.ok(
    await prisma.auditLog.findFirst({
      where: { entityId: lockProgramme.id, afterJson: { path: ["correctionReason"], equals: "Correct setup mistake" } },
    }),
  );
  await postAction(
    settingsPath,
    cookie,
    await settingsForm(),
    "shortName",
    { ...gradeFields, gradeFrom: "3", gradeTo: "8", correction: "on", correctionReason: "Correct setup mistake" },
    true,
  );
  html = await (await fetch(base + calendarPath, { headers: { cookie } })).text();
  const yearFields = { name: "Lock year", startDate: "2040-01-01", endDate: "2041-01-15" };
  await postAction(calendarPath, cookie, html, `edit_year_${lockYear.id}`, yearFields, true);
  await postAction(calendarPath, cookie, html, `edit_year_${lockYear.id}`, {
    ...yearFields,
    correction: "on",
    correctionReason: "Correct calendar dates",
  });
  assert.ok(
    await prisma.auditLog.findFirst({
      where: { entityId: lockYear.id, afterJson: { path: ["correctionReason"], equals: "Correct calendar dates" } },
    }),
  );
  html = await (await fetch(base + calendarPath, { headers: { cookie } })).text();
  const termFields = { name: "Lock term", startDate: "2040-01-01", endDate: "2040-03-30" };
  await postAction(calendarPath, cookie, html, `edit_term_${term.id}`, termFields, true);
  await postAction(calendarPath, cookie, html, `edit_term_${term.id}`, {
    ...termFields,
    correction: "on",
    correctionReason: "Correct term end date",
  });
  assert.ok(
    await prisma.auditLog.findFirst({
      where: { entityId: term.id, afterJson: { path: ["correctionReason"], equals: "Correct term end date" } },
    }),
  );
  const newTerm = { name: "Second term", startDate: "2040-04-01", endDate: "2040-06-30" };
  await postAction(calendarPath, cookie, html, `term_${lockYear.id}`, newTerm, true);
  await postAction(calendarPath, cookie, html, `term_${lockYear.id}`, {
    ...newTerm,
    correction: "on",
    correctionReason: "Add missing term dates",
  });
  const secondTerm = await prisma.academicTerm.findFirstOrThrow({
    where: { academicYearId: lockYear.id, name: "Second term" },
  });
  assert.ok(
    await prisma.auditLog.findFirst({
      where: { entityId: secondTerm.id, afterJson: { path: ["correctionReason"], equals: "Add missing term dates" } },
    }),
  );
  assert.equal((await prisma.academicYear.findUniqueOrThrow({ where: { id: year.id } })).startedAt, null);
});

test("concurrent class creation cannot invalidate a programme range correction", async () => {
  const raceSchool = await prisma.school.create({ data: { name: "Range race school" } });
  const raceCampus = await prisma.campus.create({
    data: { schoolId: raceSchool.id, name: "Race campus", code: "RACE" },
  });
  const raceAdmin = await prisma.user.create({
    data: {
      schoolId: raceSchool.id,
      name: "Race admin",
      email: email("range-race-admin"),
      passwordHash: "x",
      role: "SUPER_ADMIN",
    },
  });
  const raceCurriculum = await prisma.curriculum.create({
    data: { schoolId: raceSchool.id, code: "RACE", name: "Race curriculum" },
  });
  const raceProgramme = await prisma.programme.create({
    data: {
      curriculumId: raceCurriculum.id,
      code: "RACE",
      name: "Race programme",
      shortName: "RACE",
      gradeFrom: 1,
      gradeTo: 5,
    },
  });
  const raceGrade = await prisma.grade.create({ data: { campusId: raceCampus.id, name: "Race grade", level: 5 } });
  const cookie = await cookieFor(raceAdmin);
  const settingsPath = "/admin/settings/academic-functions",
    classPath = "/classes/new";
  const settings = await (await fetch(base + settingsPath, { headers: { cookie } })).text();
  const position = settings.indexOf('value="RACE"');
  assert.notEqual(position, -1);
  const form = settings.slice(settings.lastIndexOf("<form", position), settings.indexOf("</form>", position) + 7);
  const classForm = await (await fetch(base + classPath, { headers: { cookie } })).text();
  const [rangeResult, classResult] = await Promise.all([
    postAction(
      settingsPath,
      cookie,
      form,
      "shortName",
      { shortName: "RACE", name: "Race programme", active: "on", gradeFrom: "1", gradeTo: "4" },
      "either",
    ),
    postAction(
      classPath,
      cookie,
      classForm,
      "name",
      {
        campusId: raceCampus.id,
        name: "Race class",
        capacity: "20",
        gradeId: raceGrade.id,
        programmeId: raceProgramme.id,
      },
      "either",
    ),
  ]);
  const rangeSucceeded = !(rangeResult.headers.get("location") ?? "").includes("error=");
  const classSucceeded = !(classResult.headers.get("location") ?? "").includes("error=");
  assert.ok(!(rangeSucceeded && classSucceeded));
  const saved = await prisma.programme.findUniqueOrThrow({ where: { id: raceProgramme.id } });
  const raceClass = await prisma.class.findFirst({ where: { campusId: raceCampus.id, name: "Race class" } });
  assert.ok(!raceClass || saved.gradeTo >= raceGrade.level);
});

test("starting a year serializes with school-wide programme range changes", async () => {
  const raceSchool = await prisma.school.create({ data: { name: "Start race school" } });
  const raceAdmin = await prisma.user.create({
    data: {
      schoolId: raceSchool.id,
      name: "Start race admin",
      email: email("start-race-admin"),
      passwordHash: "x",
      role: "SUPER_ADMIN",
    },
  });
  const raceCurriculum = await prisma.curriculum.create({
    data: { schoolId: raceSchool.id, code: "START", name: "Start curriculum" },
  });
  const raceProgramme = await prisma.programme.create({
    data: {
      curriculumId: raceCurriculum.id,
      code: "START",
      name: "Start programme",
      shortName: "START",
      gradeFrom: 1,
      gradeTo: 5,
    },
  });
  const raceYear = await prisma.academicYear.create({
    data: {
      schoolId: raceSchool.id,
      name: "Start race year",
      current: true,
      startDate: new Date("2040-01-01T00:00:00Z"),
      endDate: new Date("2040-12-31T00:00:00Z"),
      terms: {
        create: {
          name: "Term 1",
          startDate: new Date("2040-01-01T00:00:00Z"),
          endDate: new Date("2040-03-31T00:00:00Z"),
        },
      },
    },
  });
  const cookie = await cookieFor(raceAdmin);
  const settingsPath = "/admin/settings/academic-functions",
    calendarPath = "/admin/academic-calendar";
  const settings = await (await fetch(base + settingsPath, { headers: { cookie } })).text();
  const position = settings.indexOf('value="START"');
  assert.notEqual(position, -1);
  const form = settings.slice(settings.lastIndexOf("<form", position), settings.indexOf("</form>", position) + 7);
  const calendar = await (await fetch(base + calendarPath, { headers: { cookie } })).text();
  await Promise.all([
    postAction(
      settingsPath,
      cookie,
      form,
      "shortName",
      { shortName: "START", name: "Start programme", active: "on", gradeFrom: "1", gradeTo: "6" },
      "either",
    ),
    postAction(calendarPath, cookie, calendar, `start_${raceYear.id}`, { confirmStart: "on" }, "either"),
  ]);
  if (!(await prisma.academicYear.findUniqueOrThrow({ where: { id: raceYear.id } })).startedAt) {
    const refreshedCalendar = await (await fetch(base + calendarPath, { headers: { cookie } })).text();
    await postAction(calendarPath, cookie, refreshedCalendar, `start_${raceYear.id}`, { confirmStart: "on" });
  }
  assert.ok((await prisma.academicYear.findUniqueOrThrow({ where: { id: raceYear.id } })).startedAt);
  const saved = await prisma.programme.findUniqueOrThrow({ where: { id: raceProgramme.id } });
  assert.ok([5, 6].includes(saved.gradeTo));
  const refreshed = await (await fetch(base + settingsPath, { headers: { cookie } })).text();
  const refreshedPosition = refreshed.indexOf('value="START"');
  const refreshedForm = refreshed.slice(
    refreshed.lastIndexOf("<form", refreshedPosition),
    refreshed.indexOf("</form>", refreshedPosition) + 7,
  );
  await postAction(
    settingsPath,
    cookie,
    refreshedForm,
    "shortName",
    { shortName: "START", name: "Start programme", active: "on", gradeFrom: "1", gradeTo: "7" },
    true,
  );
  assert.equal((await prisma.programme.findUniqueOrThrow({ where: { id: raceProgramme.id } })).gradeTo, saved.gradeTo);
});

test("database rejects overlapping dated enrollments and academic updates record audit snapshots", async () => {
  const scoreAudit = await prisma.auditLog.findFirstOrThrow({ where: { schoolId: school.id, action: "record-score" } });
  assert.equal(scoreAudit.beforeJson.score, null);
  assert.equal(scoreAudit.afterJson.score, 80);
  const scopeStudent = await prisma.student.findFirstOrThrow({
    where: { campusId: campus.id, code: { startsWith: "Scope Bob-" } },
  });
  const previous = await prisma.studentYearEnrollment.findFirstOrThrow({
    where: { studentId: scopeStudent.id, academicYearId: year.id },
  });
  await assert.rejects(
    prisma.studentYearEnrollment.create({
      data: {
        campusId: campus.id,
        studentId: scopeStudent.id,
        academicYearId: year.id,
        programmeId: programme.id,
        gradeId: previous.gradeId,
        homeroomId: previous.homeroomId,
        startDate: previous.startDate,
        endDate: new Date(),
        status: "WITHDRAWN",
      },
    }),
  );
  const foreignYear = await prisma.academicYear.create({
    data: {
      schoolId: outsider.schoolId,
      name: "Foreign year",
      startDate: year.startDate,
      endDate: year.endDate,
    },
  });
  await assert.rejects(
    prisma.studentYearEnrollment.create({
      data: {
        campusId: campus.id,
        studentId: scopeStudent.id,
        academicYearId: foreignYear.id,
        programmeId: programme.id,
        gradeId: previous.gradeId,
        homeroomId: previous.homeroomId,
        startDate: previous.startDate,
      },
    }),
  );
  await assert.rejects(
    prisma.subjectSection.create({
      data: {
        campusId: campus.id,
        academicYearId: foreignYear.id,
        programmeId: programme.id,
        subjectId: subject.id,
        name: "Foreign year class",
      },
    }),
  );
  await assert.rejects(
    prisma.user.update({ where: { id: scopeStudent.userId }, data: { schoolId: outsider.schoolId } }),
  );
});

test("programme calendars override the school calendar without moving existing records", async () => {
  const cookie = await cookieFor(admin);
  const path = "/admin/academic-calendar";
  const day = (offset) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
  await prisma.academicYear.update({ where: { id: year.id }, data: { current: true } });
  const effective = async () =>
    (await get(cookie, "?view=catalog")).data.effectiveCurrentYears.find(
      (item) => item.campusId === campus.id && item.programmeId === programme.id,
    )?.academicYearId;
  assert.equal(await effective(), year.id);
  const view = `?programme=${programme.id}`;
  let html = await (await fetch(base + path + view, { headers: { cookie } })).text();
  assert.match(html, /This calendar is shown as a fallback/);
  const fields = {
    view_programme: programme.id,
    programmeId: programme.id,
    name: "Programme year",
    startDate: day(-10),
    endDate: day(100),
  };
  const created = await postAction(path, cookie, html, "programmeId", fields);
  assert.match(created.headers.get("location") ?? "", /programme=/);
  const override = await prisma.academicYear.findFirstOrThrow({
    where: { schoolId: school.id, campusId: null, programmeId: programme.id, name: "Programme year" },
  });
  assert.equal(override.current, false);
  html = await (await fetch(base + path + view, { headers: { cookie } })).text();
  await postAction(path, cookie, html, `current_${override.id}`, { view_programme: programme.id });
  assert.equal(await effective(), override.id);
  const output = execFileSync(process.execPath, ["scripts\\preview-legacy-academic.mjs", "--school", school.id], {
    encoding: "utf8",
  });
  assert.equal(
    output
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line))
      .find((row) => row.type === "student" && row.studentId === student.id).currentYearId,
    override.id,
  );
  const sectionBefore = await prisma.subjectSection.findUniqueOrThrow({ where: { id: sectionId } });
  assert.equal(sectionBefore.academicYearId, year.id);
  const blocked = await post(cookie, {
    action: "create-section",
    campusId: campus.id,
    academicYearId: year.id,
    programmeId: programme.id,
    subjectId: subject.id,
    name: "Wrong current calendar",
  });
  assert.equal(blocked.status, 400);
  assert.match(blocked.error, /current academic year/);
  html = await (await fetch(base + path + view, { headers: { cookie } })).text();
  await postAction(path, cookie, html, `term_${override.id}`, {
    view_programme: programme.id,
    name: "First term",
    startDate: day(-10),
    endDate: day(30),
  });
  assert.ok(await prisma.academicTerm.findFirst({ where: { academicYearId: override.id, name: "First term" } }));
  assert.equal(
    (
      await post(cookie, {
        action: "create-section",
        campusId: campus.id,
        academicYearId: override.id,
        programmeId: programme.id,
        subjectId: subject.id,
        name: "Programme calendar class",
      })
    ).status,
    201,
  );
  const otherProgramme = await prisma.programme.findFirstOrThrow({
    where: { curriculumId: programme.curriculumId, code: "CP" },
  });
  await assert.rejects(
    prisma.subjectSection.create({
      data: {
        campusId: campus.id,
        academicYearId: override.id,
        programmeId: otherProgramme.id,
        subjectId: subject.id,
        name: "Wrong programme",
      },
    }),
  );
  await assert.rejects(
    prisma.academicYear.create({
      data: {
        schoolId: outsider.schoolId,
        programmeId: programme.id,
        name: "Wrong school",
        startDate: new Date(day(-10)),
        endDate: new Date(day(100)),
      },
    }),
  );
  await assert.rejects(
    prisma.academicYear.update({ where: { id: override.id }, data: { programmeId: otherProgramme.id } }),
  );
  html = await (await fetch(base + path + view, { headers: { cookie } })).text();
  await postAction(path, cookie, html, `clear_${override.id}`, { view_programme: programme.id });
  assert.equal(await effective(), year.id);
  await prisma.academicYear.update({ where: { id: year.id }, data: { current: false } });
  assert.equal((await prisma.subjectSection.findUniqueOrThrow({ where: { id: sectionId } })).academicYearId, year.id);
});

test("legacy preview is read-only and reports missing current-year configuration", async () => {
  const before = await prisma.studentYearEnrollment.count();
  const output = execFileSync(process.execPath, ["scripts\\preview-legacy-academic.mjs", "--school", school.id], {
    encoding: "utf8",
  });
  const rows = output
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.ok(
    rows.some(
      (row) => row.type === "student" && row.studentId === student.id && row.blockers.includes("NO_CURRENT_YEAR"),
    ),
  );
  assert.ok(rows.some((row) => row.type === "summary" && row.legacy.lessons > 0));
  assert.equal(await prisma.studentYearEnrollment.count(), before);
});

test("finance transaction creates and deletes have atomic scoped audit records", async () => {
  const cookie = (await cookieFor(admin)).replace("edupro_campus=all", `edupro_campus=${campus.id}`);
  const path = "/admin/finance";
  let html = await (await fetch(base + path, { headers: { cookie } })).text();
  await postAction(path, cookie, html, "amount", {
    type: "INCOME",
    category: "Audit test",
    amount: "12.5",
    date: new Date().toISOString().slice(0, 10),
  });
  const row = await prisma.transaction.findFirstOrThrow({ where: { campusId: campus.id, category: "Audit test" } });
  assert.equal(
    (await prisma.auditLog.findFirstOrThrow({ where: { entityId: row.id, action: "create", schoolId: school.id } }))
      .afterJson.amount,
    12.5,
  );
  html = await (await fetch(base + path, { headers: { cookie } })).text();
  html = html.replace('aria-label="Delete transaction"', 'name="delete-transaction"');
  await postAction(path, cookie, html, "delete-transaction", {});
  assert.equal(await prisma.transaction.findUnique({ where: { id: row.id } }), null);
  assert.equal(
    (await prisma.auditLog.findFirstOrThrow({ where: { entityId: row.id, action: "delete", schoolId: school.id } }))
      .beforeJson.amount,
    12.5,
  );
});

test("archive closes active memberships while preserving records", async () => {
  const cookie = await cookieFor(admin);
  async function enroll() {
    const startDate = new Date().toISOString();
    const yearResult = await post(cookie, {
      action: "create-year-enrollment",
      campusId: campus.id,
      studentId: student.id,
      academicYearId: year.id,
      programmeId: programme.id,
      gradeId: grade.id,
      homeroomId: homeroom.id,
      startDate,
    });
    assert.equal(yearResult.status, 201);
    const sectionResult = await post(cookie, {
      action: "enroll-student",
      sectionId,
      studentId: student.id,
      joinedAt: startDate,
    });
    assert.equal(sectionResult.status, 201);
    return { yearId: yearResult.data.id, enrollmentId: sectionResult.data.id };
  }
  const first = await enroll();
  assert.equal(
    (
      await post(cookie, {
        action: "end-enrollment",
        enrollmentId: first.enrollmentId,
        leftAt: new Date(Date.now() + 86_400_000).toISOString(),
      })
    ).status,
    200,
  );
  let html = await (await fetch(`${base}/students?q=S1`, { headers: { cookie } })).text();
  await postAction("/students", cookie, html, `archive-${student.id}`, {});
  assert.equal(
    (await prisma.studentYearEnrollment.findUniqueOrThrow({ where: { id: first.yearId } })).status,
    "WITHDRAWN",
  );
  assert.ok(
    (await prisma.sectionEnrollment.findUniqueOrThrow({ where: { id: first.enrollmentId } })).leftAt < new Date(),
  );
  html = await (await fetch(`${base}/students?status=archived&q=S1`, { headers: { cookie } })).text();
  await postAction("/students", cookie, html, `restore-${student.id}`, {});
  assert.equal(await prisma.taskSubmission.count({ where: { studentId: student.id } }), 1);
});

test("manual programmes require explicit range values while accepting early years", async () => {
  const s = await prisma.school.create({ data: { name: "Manual programme school" } });
  const curriculum = await prisma.curriculum.create({ data: { schoolId: s.id, code: "M", name: "Manual" } });
  const admin = await prisma.user.create({
    data: { schoolId: s.id, name: "Admin", email: email("manual-range-admin"), passwordHash: "x", role: "SUPER_ADMIN" },
  });
  const cookie = await cookieFor(admin),
    path = "/admin/curricula";
  const html = await (await fetch(base + path, { headers: { cookie } })).text();
  const fields = { curriculumId: curriculum.id, code: "EARLY", name: "Early years" };
  await postAction(path, cookie, html, "curriculumId", { ...fields, gradeFrom: "", gradeTo: "0" }, true);
  await postAction(path, cookie, html, "curriculumId", { ...fields, gradeFrom: "-2" }, true);
  assert.equal(await prisma.programme.count({ where: { curriculumId: curriculum.id } }), 0);
  await postAction(path, cookie, html, "curriculumId", { ...fields, gradeFrom: "-2", gradeTo: "0" });
  const programme = await prisma.programme.findFirstOrThrow({ where: { curriculumId: curriculum.id } });
  assert.equal(programme.gradeFrom, -2);
  assert.equal(programme.gradeTo, 0);
});

test("one school and one campus: extra campuses stay hidden and the school theme is saved once", async () => {
  const s = await prisma.school.create({ data: { name: "Single school", settings: { theme: "classic" } } });
  const main = await prisma.campus.create({ data: { schoolId: s.id, name: "Main campus", code: "MAIN" } });
  await prisma.campus.create({ data: { schoolId: s.id, name: "Hidden campus", code: "HID" } });
  const schoolAdmin = await prisma.user.create({
    data: { schoolId: s.id, name: "Admin", email: email("single-admin"), passwordHash: "x", role: "SUPER_ADMIN" },
  });
  const cookie = await cookieFor(schoolAdmin),
    settingsPath = "/admin/settings/school";
  const catalog = (await get(cookie, "?view=catalog")).data;
  assert.deepEqual(
    catalog.campuses.map((item) => item.id),
    [main.id],
  );
  for (const hidden of ["/admin/campuses", "/admin/transfers", "/admin/campus-reports"]) {
    assert.equal((await fetch(base + hidden, { headers: { cookie }, redirect: "manual" })).status, 404);
  }
  const home = await (await fetch(base + "/", { headers: { cookie } })).text();
  assert.doesNotMatch(home, /aria-label="Campus"/);
  let html = await (await fetch(base + settingsPath, { headers: { cookie } })).text();
  assert.doesNotMatch(html, /Lock this theme|campus logo policy|Time zone policy/i);
  assert.doesNotMatch(html.split("</main>")[0], /class="[^"]*theme-purple/);
  await postAction(settingsPath, cookie, html, "theme", { theme: "purple" });
  assert.equal((await prisma.school.findUniqueOrThrow({ where: { id: s.id } })).settings.theme, "purple");
  assert.equal((await prisma.campus.findUniqueOrThrow({ where: { id: main.id } })).settings.themeOverride, undefined);
  html = await (await fetch(base + settingsPath, { headers: { cookie } })).text();
  assert.match(html, /theme-purple/);
  assert.ok(await prisma.auditLog.findFirst({ where: { schoolId: s.id, entity: "schoolTheme" } }));
  const profilePath = "/admin/campus-settings";
  html = await (await fetch(base + profilePath, { headers: { cookie } })).text();
  assert.match(html, /School profile/);
  assert.doesNotMatch(html, /Instruction language|Programme availability|Staff campus access/);
  await postAction(profilePath, cookie, html, "principal", {
    name: "Main campus",
    principal: "Head Teacher",
    city: "Siem Reap",
  });
  const saved = await prisma.campus.findUniqueOrThrow({ where: { id: main.id } });
  assert.equal(saved.settings.principal, "Head Teacher");
  assert.equal(
    (await prisma.campus.findFirstOrThrow({ where: { schoolId: s.id, code: "HID" } })).settings.principal,
    undefined,
  );
});
