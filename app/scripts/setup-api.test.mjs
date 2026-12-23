import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { SignJWT } from "jose";
import { execFileSync } from "node:child_process";

const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
if (!/^edupro_setup_test_[a-f0-9]{12}$/.test(database)) throw new Error("Use a dedicated setup test database.");
const base = process.env.BASE ?? "http://127.0.0.1:31773";
const prisma = new PrismaClient();
const now = Date.now();
const schoolPath = "/api/v1/setup/school";
const calendarPath = "/api/v1/setup/calendar";
let school, admin, teacher, otherYear, otherProgramme, adminCookie, teacherCookie;

async function cookieFor(user, role = user.role) {
  const token = await new SignJWT({
    uid: user.id,
    name: user.name,
    email: user.email,
    role,
    schoolId: user.schoolId,
    campusId: user.campusId,
    profileId: null,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  return `edupro_session=${token}`;
}

async function call(path, { cookie, method = "GET", body, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    redirect: "manual",
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body ? { "content-type": "application/json", origin: base } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, ...(await response.json()) };
}

const command = (body) => call(calendarPath, { cookie: adminCookie, method: "POST", body });
const patch = (body) => call(schoolPath, { cookie: adminCookie, method: "PATCH", body });
const years = async () => (await call(calendarPath, { cookie: adminCookie })).data.years;

/** Submits one of the calendar screen's forms, found by its unique hidden field. */
async function submitForm(marker, values) {
  const path = "/admin/academic-calendar";
  const html = await (await fetch(base + path, { headers: { cookie: adminCookie } })).text();
  const end = html.indexOf(`name="${marker}"`);
  assert.notEqual(end, -1, `Missing ${marker}`);
  const data = new FormData();
  for (const [tag, name] of html
    .slice(html.lastIndexOf("<form", end), end)
    .matchAll(/<input[^>]*name="(\$ACTION_[^"]+)"[^>]*>/g)) {
    const raw = tag.match(/value="([^"]*)"/)?.[1] ?? "";
    data.set(
      name,
      raw
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/&amp;/g, "&"),
    );
  }
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  const response = await fetch(base + path, {
    method: "POST",
    headers: { cookie: adminCookie },
    body: data,
    redirect: "manual",
  });
  assert.equal(response.status, 303);
  return new URL(response.headers.get("location"), base).searchParams;
}

before(async () => {
  // The first-run script only acts on an empty database, so it has to run before anything else.
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "prisma/seeds/bootstrap.ts"], {
    env: {
      ...process.env,
      ADMIN_EMAIL: `first-run-${now}@test.invalid`,
      ADMIN_PASSWORD: "first-run-password",
      SCHOOL_NAME: "First Run School",
    },
  });
  school = await prisma.school.create({
    data: { name: "Setup School", settings: { theme: "purple", schoolProfile: { ibCode: "000111" } } },
  });
  const campus = await prisma.campus.create({ data: { schoolId: school.id, name: "Main", code: "MAIN" } });
  const user = (role, extra = {}) =>
    prisma.user.create({
      data: {
        schoolId: school.id,
        name: role,
        email: `${role}-${now}@test.invalid`,
        passwordHash: "x",
        role,
        ...extra,
      },
    });
  admin = await user("SUPER_ADMIN");
  teacher = await user("TEACHER", { campusId: campus.id });

  const other = await prisma.school.create({ data: { name: "Other School" } });
  otherYear = await prisma.academicYear.create({
    data: {
      schoolId: other.id,
      name: "Other year",
      startDate: new Date("2030-08-01"),
      endDate: new Date("2031-06-30"),
    },
  });
  const curriculum = await prisma.curriculum.create({ data: { schoolId: other.id, code: "IB", name: "IB" } });
  otherProgramme = await prisma.programme.create({
    data: { curriculumId: curriculum.id, code: "PYP", name: "PYP", gradeFrom: 1, gradeTo: 5 },
  });

  adminCookie = await cookieFor(admin);
  teacherCookie = await cookieFor(teacher);
});

after(async () => prisma.$disconnect());

test("the first-run setup creates every level its programmes use", async () => {
  const firstRun = await prisma.school.findFirstOrThrow({
    where: { name: "First Run School" },
    include: { campuses: { include: { grades: true } }, curricula: { include: { programmes: true } } },
  });
  const levels = new Map(firstRun.campuses[0].grades.map((grade) => [grade.level, grade.name]));
  for (const programme of firstRun.curricula.flatMap((curriculum) => curriculum.programmes)) {
    for (let level = programme.gradeFrom; level <= programme.gradeTo; level++)
      assert.ok(levels.has(level), `${programme.code} level ${level}`);
  }
  assert.deepEqual([levels.get(-2), levels.get(0), levels.get(13)], ["Nursery", "Kindergarten", "Grade 13"]);
});

test("signed-out, non-admin and forged sessions get a status code and no data", async () => {
  for (const path of [schoolPath, calendarPath, "/api/academic"]) {
    assert.equal((await call(path)).status, 401, path);
  }
  for (const path of [schoolPath, calendarPath]) {
    assert.equal((await call(path, { cookie: teacherCookie })).status, 403, path);
    assert.equal((await call(path, { cookie: await cookieFor(teacher, "SUPER_ADMIN") })).status, 401, path);
  }
  const write = await call(schoolPath, { cookie: teacherCookie, method: "PATCH", body: { name: "Taken over" } });
  assert.equal(write.status, 403);
  assert.equal((await prisma.school.findUniqueOrThrow({ where: { id: school.id } })).name, "Setup School");
});

test("changes from another origin or without JSON are refused", async () => {
  for (const headers of [{ origin: "http://evil.example" }, { "content-type": "text/plain" }]) {
    const response = await call(schoolPath, { cookie: adminCookie, method: "PATCH", body: { name: "X" }, headers });
    assert.equal(response.status, 403);
  }
});

test("the school profile updates only the fields sent and keeps other settings", async () => {
  const saved = await patch({ name: "New name", address: "1 Riverside", timezone: "Asia/Bangkok" });
  assert.equal(saved.status, 200);
  assert.deepEqual(
    [saved.data.name, saved.data.address, saved.data.timezone, saved.data.currency],
    ["New name", "1 Riverside", "Asia/Bangkok", "USD"],
  );
  assert.equal((await patch({ city: "Phnom Penh" })).data.address, "1 Riverside");

  const stored = await prisma.school.findUniqueOrThrow({ where: { id: school.id } });
  assert.equal(stored.settings.theme, "purple");
  assert.equal(stored.settings.schoolProfile.ibCode, "000111");
  assert.equal(await prisma.auditLog.count({ where: { schoolId: school.id, entity: "school" } }), 2);
});

test("invalid school details are rejected", async () => {
  for (const body of [
    {},
    { name: " " },
    { timezone: "Nowhere/City" },
    { primaryColor: "red" },
    { logoUrl: "javascript:alert(1)" },
    { modules: {} },
  ]) {
    assert.equal((await patch(body)).status, 400, JSON.stringify(body));
  }
});

test("years and terms follow the calendar rules", async () => {
  const dates = { name: "2030-2031", startDate: "2030-08-01", endDate: "2031-06-30" };
  assert.equal((await command({ action: "create-year", ...dates, endDate: "2030-07-01" })).status, 400);
  assert.equal((await command({ action: "create-year", ...dates, startDate: "2030-02-31" })).status, 400);
  assert.equal((await command({ action: "create-year", ...dates, programmeId: otherProgramme.id })).status, 400);
  const created = await command({ action: "create-year", ...dates });
  assert.equal(created.status, 201);
  const yearId = created.data.id;

  const start = { action: "start-year", yearId, confirm: true };
  assert.match((await command(start)).error, /current/);
  assert.equal((await command({ action: "set-current-year", yearId })).status, 200);
  const empty = await command(start);
  assert.deepEqual([empty.status, empty.error], [409, "Add at least one term before starting the year."]);

  const term = { action: "create-term", yearId, name: "Term 1", startDate: "2030-08-01", endDate: "2030-12-15" };
  const first = await command(term);
  assert.equal(first.status, 201);
  assert.equal(
    (await command({ ...term, name: "Overlap", startDate: "2030-12-01", endDate: "2031-01-30" })).status,
    409,
  );
  assert.equal(
    (await command({ ...term, name: "Outside", startDate: "2031-07-01", endDate: "2031-07-30" })).status,
    409,
  );
  assert.equal((await command({ action: "update-year", yearId, ...dates, startDate: "2030-09-01" })).status, 409);
  assert.equal((await command(start)).status, 200);

  const change = {
    action: "update-term",
    termId: first.data.id,
    name: "Term 1",
    startDate: "2030-08-02",
    endDate: "2030-12-15",
  };
  assert.equal((await command(change)).status, 409);
  assert.equal((await command({ ...change, correctionReason: "Holiday moved by the school" })).status, 200);

  const [year] = await years();
  assert.equal(year.current, true);
  assert.deepEqual(
    year.terms.map((t) => [t.name, t.startDate.slice(0, 10)]),
    [["Term 1", "2030-08-02"]],
  );
});

test("another school's calendar cannot be seen or changed", async () => {
  assert.ok((await years()).every((year) => year.id !== otherYear.id));
  for (const body of [
    { action: "set-current-year", yearId: otherYear.id },
    { action: "create-term", yearId: otherYear.id, name: "T", startDate: "2030-09-01", endDate: "2030-10-01" },
    { action: "update-year", yearId: otherYear.id, name: "Changed", startDate: "2030-08-01", endDate: "2031-06-30" },
  ]) {
    assert.equal((await command(body)).status, 404, body.action);
  }
  assert.equal((await prisma.academicYear.findUniqueOrThrow({ where: { id: otherYear.id } })).name, "Other year");
});

const programmePath = "/api/v1/setup/programmes";
const programmeCommand = (body) => call(programmePath, { cookie: adminCookie, method: "POST", body });
const curricula = async () => (await call(programmePath, { cookie: adminCookie })).data.curricula;
const find = async (curriculumCode, code) =>
  (await curricula()).find((group) => group.code === curriculumCode).programmes.find((item) => item.code === code);
const labels = (programme) => programme.levels.map((level) => level.label);
const save = (curriculumCode, programmeCode, extra = {}) =>
  programmeCommand({ action: "save-programme", curriculumCode, programmeCode, active: true, ...extra });

test("the catalogue offers each programme with its own level names", async () => {
  assert.equal((await call(programmePath)).status, 401);
  assert.equal((await call(programmePath, { cookie: teacherCookie })).status, 403);
  assert.deepEqual(labels(await find("CAMBRIDGE", "A_LEVEL")), ["Year 12", "Year 13"]);
  assert.deepEqual(labels(await find("IB", "DP")), ["Grade 11", "Grade 12"]);
  for (const code of ["EARLY_YEARS", "EYIC"]) {
    assert.deepEqual(labels(await find("EARLY_YEARS", code)), ["Nursery", "Pre-K", "Kindergarten"]);
  }
  const national = (await curricula()).find((group) => group.code === "NATIONAL").programmes;
  assert.deepEqual(national.map((item) => [item.code, item.gradeFrom, item.gradeTo, item.offered]).sort(), [
    ["HIGH_SCHOOL", 10, 12, false],
    ["MIDDLE_SCHOOL", 7, 9, false],
    ["PRIMARY_SCHOOL", 1, 6, false],
  ]);
});

test("offering a programme creates its levels and keeps the school's choices", async () => {
  assert.equal((await save("CAMBRIDGE", "A_LEVEL")).status, 201);
  assert.equal((await save("NATIONAL", "PRIMARY_SCHOOL")).status, 201);
  const aLevel = await find("CAMBRIDGE", "A_LEVEL");
  assert.deepEqual(
    [aLevel.offered, aLevel.levelTerm, aLevel.levels.every((level) => level.exists)],
    [true, "YEAR", true],
  );
  const levels = await prisma.grade.findMany({ where: { campus: { schoolId: school.id } }, orderBy: { level: "asc" } });
  assert.deepEqual(
    levels.map((grade) => grade.level),
    [1, 2, 3, 4, 5, 6, 12, 13],
  );

  assert.equal((await save("NATIONAL", "PRIMARY_SCHOOL", { levelTerm: "YEAR" })).status, 200);
  assert.equal(labels(await find("NATIONAL", "PRIMARY_SCHOOL"))[0], "Year 1");

  assert.equal((await programmeCommand({ action: "save-level", level: 0, name: "Reception" })).status, 200);
  assert.equal((await save("EARLY_YEARS", "EYIC")).status, 201);
  assert.deepEqual(labels(await find("EARLY_YEARS", "EYIC")), ["Nursery", "Pre-K", "Reception"]);

  const other = await prisma.programme.findUniqueOrThrow({ where: { id: otherProgramme.id } });
  assert.deepEqual([other.levelTerm, other.gradeTo], ["GRADE", 5]);
});

test("programme changes are validated and locked once a year has started", async () => {
  assert.equal((await save("IB", "UNKNOWN")).status, 404);
  assert.equal((await save("IB", "PYP", { gradeFrom: 1 })).status, 400);
  assert.equal((await save("IB", "PYP", { gradeFrom: 5, gradeTo: 1 })).status, 400);
  assert.equal((await save("IB", "PYP", { levelTerm: "FORM" })).status, 400);
  assert.equal((await save("IB", "PYP")).status, 201);

  const change = { gradeFrom: 1, gradeTo: 6 };
  assert.equal((await save("IB", "PYP", change)).status, 409);
  assert.equal((await save("IB", "PYP", { ...change, correctionReason: "The school adds a sixth year" })).status, 200);
  assert.equal((await find("IB", "PYP")).gradeTo, 6);

  assert.equal((await programmeCommand({ action: "set-curriculum", curriculumCode: "IB", active: false })).status, 200);
  assert.equal((await find("IB", "PYP")).offered, false);
  assert.equal((await save("IB", "MYP")).status, 409);
  assert.equal((await programmeCommand({ action: "set-curriculum", curriculumCode: "IB", active: true })).status, 200);
});

test("the level screens say Year or Grade as each programme does", async () => {
  const screen = async (path) => (await fetch(base + path, { headers: { cookie: adminCookie } })).text();
  const levels = await screen("/admin/grades-levels");
  for (const text of ["Years 12–13", ">Year 12<", "Grades 1–6", ">Grade 1<", "Nursery – Reception"])
    assert.ok(levels.includes(text), text);
  assert.ok((await screen("/admin/curricula")).includes("Years 12–13"));
});

test("the calendar screen still saves through the same rules", async () => {
  const values = { name: "2032-2033", startDate: "2032-08-01", endDate: "2033-06-30" };
  assert.equal((await submitForm("create_year", values)).get("saved"), "1");
  const year = await prisma.academicYear.findFirstOrThrow({ where: { schoolId: school.id, name: "2032-2033" } });

  const term = { name: "Term 1", startDate: "2032-08-01", endDate: "2032-12-15" };
  assert.equal((await submitForm(`term_${year.id}`, term)).get("saved"), "1");
  const rejected = await submitForm(`term_${year.id}`, { ...term, name: "Term 2" });
  assert.equal(rejected.get("error"), "Terms in the same year cannot overlap.");
  const duplicate = await submitForm(`term_${year.id}`, {
    name: "Term 1",
    startDate: "2033-01-01",
    endDate: "2033-02-01",
  });
  assert.equal(duplicate.get("error"), "A term with that name already exists.");
});

const subjectPath = "/api/v1/setup/subjects";
const subjectCommand = (body) => call(subjectPath, { cookie: adminCookie, method: "POST", body });
const subjectData = async () => (await call(subjectPath, { cookie: adminCookie })).data;
const inProgramme = async (code) => (await subjectData()).programmes.find((item) => item.code === code);

test("IB CP and AP are options the school turns on", async () => {
  for (const [curriculum, code] of [
    ["IB", "CP"],
    ["COLLEGE_BOARD", "AP"],
  ]) {
    assert.equal((await find(curriculum, code)).offered, false, code);
    assert.equal(await inProgramme(code), undefined, code);
    assert.equal((await save(curriculum, code)).status, 201, code);
    assert.equal((await find(curriculum, code)).offered, true, code);
  }
  assert.deepEqual(labels(await find("COLLEGE_BOARD", "AP")), ["Grade 9", "Grade 10", "Grade 11", "Grade 12"]);
  assert.deepEqual(labels(await find("IB", "CP")), ["Grade 11", "Grade 12"]);

  assert.equal((await save("COLLEGE_BOARD", "AP", { active: false })).status, 200);
  assert.equal((await find("COLLEGE_BOARD", "AP")).offered, false);
});

test("a template adds groups, levels and core courses once, without overwriting", async () => {
  assert.equal((await call(subjectPath)).status, 401);
  assert.equal((await call(subjectPath, { cookie: teacherCookie })).status, 403);
  assert.equal((await save("IB", "DP")).status, 201);
  const { id: programmeId, hasTemplate } = await inProgramme("DP");
  assert.equal(hasTemplate, true);

  const applied = await subjectCommand({ action: "apply-template", programmeId });
  assert.equal(applied.status, 200);
  assert.ok(applied.data.subjectsCreated > 10);
  const dp = await inProgramme("DP");
  const named = (name) => dp.subjects.find((subject) => subject.name === name);
  assert.deepEqual(named("Biology").levels, ["SL", "HL"]);
  assert.deepEqual([named("Theory of knowledge").kind, named("Theory of knowledge").levels], ["CORE_COURSE", []]);
  assert.equal(dp.groups.length, 7);
  assert.ok(dp.subjects.every((subject) => subject.groupId));

  const biology = { action: "save-subject", programmeId, subjectId: named("Biology").id, name: "Biology" };
  assert.equal((await subjectCommand({ ...biology, levels: ["HL"] })).status, 200);
  const again = await subjectCommand({ action: "apply-template", programmeId });
  assert.deepEqual(again.data, { groupsCreated: 0, subjectsCreated: 0 });
  const kept = (await inProgramme("DP")).subjects.find((subject) => subject.name === "Biology");
  assert.deepEqual([kept.levels, kept.groupId], [["HL"], named("Biology").groupId]);

  assert.equal(
    (await subjectCommand({ action: "apply-template", programmeId: (await find("COLLEGE_BOARD", "AP")).id })).status,
    409,
  );
  const national = (await find("NATIONAL", "PRIMARY_SCHOOL")).id;
  assert.equal((await subjectCommand({ action: "apply-template", programmeId: national })).status, 404);
  assert.equal((await subjectCommand({ action: "apply-template", programmeId: otherProgramme.id })).status, 404);
});

test("subject names are unique within a programme, and groups stay in theirs", async () => {
  const dp = (await inProgramme("DP")).id;
  const pyp = (await inProgramme("PYP")).id;
  const create = (programmeId, extra = {}) =>
    subjectCommand({ action: "save-subject", programmeId, name: "Biology", ...extra });
  assert.equal((await create(dp)).status, 409);
  assert.equal((await create(pyp, { levels: ["SL", "SL"] })).status, 400);
  const sciences = (await inProgramme("DP")).groups.find((group) => group.name === "Sciences");
  assert.equal((await create(pyp, { groupId: sciences.id })).status, 404);
  const created = await create(pyp);
  assert.equal(created.status, 201);

  const group = await subjectCommand({ action: "save-group", programmeId: pyp, name: "Inquiry" });
  assert.equal(group.status, 201);
  const move = { action: "save-subject", subjectId: created.data.id, name: "Biology" };
  assert.equal((await subjectCommand({ ...move, programmeId: pyp, groupId: group.data.id })).status, 200);
  const remove = { action: "delete-group", groupId: group.data.id };
  assert.equal((await subjectCommand(remove)).status, 409);
  const sl = await subjectCommand({ ...move, programmeId: (await inProgramme("CP")).id, name: "Human biology" });
  assert.equal(sl.status, 200);
  const moved = await prisma.subject.findUniqueOrThrow({ where: { id: created.data.id } });
  assert.equal(moved.groupId, null);
  assert.equal((await subjectCommand(remove)).status, 200);

  const campus = await prisma.campus.findFirstOrThrow({ where: { schoolId: school.id } });
  await prisma.subject.create({ data: { campusId: campus.id, name: "Unassigned" } });
  await assert.rejects(prisma.subject.create({ data: { campusId: campus.id, name: "Unassigned" } }));
  await assert.rejects(
    prisma.subject.update({ where: { id: created.data.id }, data: { groupId: sciences.id } }),
    "a group of another programme",
  );
  const form = await (await fetch(`${base}/teachers/new`, { headers: { cookie: adminCookie } })).text();
  assert.ok(form.includes("Biology (IB DP)"));
});

test("a subject with classes is kept, and can only be made inactive", async () => {
  const dp = await inProgramme("DP");
  const chemistry = dp.subjects.find((subject) => subject.name === "Chemistry");
  const campus = await prisma.campus.findFirstOrThrow({ where: { schoolId: school.id } });
  const year = await prisma.academicYear.findFirstOrThrow({ where: { schoolId: school.id } });
  await prisma.subjectSection.create({
    data: {
      campusId: campus.id,
      academicYearId: year.id,
      programmeId: dp.id,
      subjectId: chemistry.id,
      name: "Chemistry A",
    },
  });
  const change = { action: "save-subject", subjectId: chemistry.id, name: "Chemistry" };
  const pyp = (await inProgramme("PYP")).id;
  assert.equal((await subjectCommand({ ...change, programmeId: pyp })).status, 409);
  assert.equal((await subjectCommand({ action: "delete-subject", subjectId: chemistry.id })).status, 409);
  assert.equal((await subjectCommand({ ...change, programmeId: dp.id, active: false })).status, 200);

  const unused = dp.subjects.find((subject) => subject.name === "Physics");
  assert.equal((await subjectCommand({ action: "delete-subject", subjectId: unused.id })).status, 200);
  assert.ok(await prisma.auditLog.count({ where: { schoolId: school.id, entity: "subject", action: "delete" } }));
});

const gradingPath = "/api/v1/setup/grading";
const gradingCommand = (body) => call(gradingPath, { cookie: adminCookie, method: "POST", body });
const gradingData = async () => (await call(gradingPath, { cookie: adminCookie })).data;
const schemesOf = async (code) => (await gradingData()).programmes.find((item) => item.code === code).schemes;
const yearNamed = async (name) =>
  (await prisma.academicYear.findFirstOrThrow({ where: { schoolId: school.id, name } })).id;

test("grading rules start from a template or the school's own, one set per programme and year", async () => {
  assert.equal((await call(gradingPath)).status, 401);
  assert.equal((await call(gradingPath, { cookie: teacherCookie })).status, 403);
  const academicYearId = await yearNamed("2030-2031");
  const programmeId = (await find("IB", "PYP")).id;
  const apply = { action: "apply-template", programmeId, academicYearId };
  assert.equal((await gradingCommand({ ...apply, academicYearId: otherYear.id })).status, 404);
  assert.equal((await gradingCommand({ ...apply, programmeId: otherProgramme.id })).status, 404);
  assert.equal((await gradingCommand(apply)).status, 201);
  assert.equal((await gradingCommand(apply)).status, 409);
  const [pyp] = await schemesOf("PYP");
  assert.deepEqual([pyp.rules.method, pyp.frozen], ["DESCRIPTORS", false]);

  const national = (await find("NATIONAL", "PRIMARY_SCHOOL")).id;
  const own = { programmeId: national, academicYearId };
  assert.equal((await gradingCommand({ action: "apply-template", ...own })).status, 404);
  const scale = {
    name: "Out of 100",
    basis: "PERCENT",
    bands: [
      { min: 0, grade: "F" },
      { min: 50, grade: "P" },
    ],
  };
  assert.equal((await gradingCommand({ action: "save", ...own, rules: { method: "POINTS" } })).status, 400);
  assert.equal(
    (await gradingCommand({ action: "save", ...own, rules: { method: "POINTS", scales: [scale] } })).status,
    201,
  );

  const myp = (await save("IB", "MYP")).data.id;
  const group = await subjectCommand({ action: "save-group", programmeId: myp, name: "Sciences" });
  assert.equal((await gradingCommand({ action: "apply-template", programmeId: myp, academicYearId })).status, 201);
  const rules = (await schemesOf("MYP"))[0].rules;
  const criteria = [{ code: "A", name: "Knowing", max: 8, subjectGroupId: group.data.id }, ...rules.criteria];
  const change = { action: "save", programmeId: myp, academicYearId, rules: { ...rules, criteria } };
  assert.equal((await gradingCommand(change)).status, 200);
  assert.equal((await subjectCommand({ action: "delete-group", groupId: group.data.id })).status, 409);
  const elsewhere = (await inProgramme("DP")).groups[0].id;
  const wrong = [{ ...criteria[0], subjectGroupId: elsewhere }, ...rules.criteria];
  assert.equal((await gradingCommand({ ...change, rules: { ...rules, criteria: wrong } })).status, 404);
});

test("marks use the year's rules and then freeze them; another year can still be set", async () => {
  const academicYearId = await yearNamed("2030-2031");
  const programmeId = (await inProgramme("DP")).id;
  const key = { programmeId, academicYearId };
  assert.equal((await gradingCommand({ action: "apply-template", ...key })).status, 201);
  const rules = (await schemesOf("DP"))[0].rules;
  const main = {
    name: "School scale",
    basis: "PERCENT",
    bands: [
      { min: 0, grade: "Not yet" },
      { min: 70, grade: "Secure" },
    ],
  };
  const custom = { ...rules, scales: [main] };
  assert.equal((await gradingCommand({ action: "save", ...key, rules: custom })).status, 200);

  const section = await prisma.subjectSection.findFirstOrThrow({ where: { programmeId, name: "Chemistry A" } });
  const grade = await prisma.grade.findFirstOrThrow({ where: { campusId: section.campusId, level: 11 } });
  const room = await prisma.class.create({ data: { campusId: section.campusId, gradeId: grade.id, name: "11A" } });
  const user = await prisma.user.create({
    data: {
      schoolId: school.id,
      name: "Marked Student",
      email: `marked-${now}@test.invalid`,
      passwordHash: "x",
      role: "STUDENT",
      campusId: section.campusId,
    },
  });
  const student = await prisma.student.create({
    data: { userId: user.id, campusId: section.campusId, code: "M-1", gradeId: grade.id, classId: room.id },
  });
  await prisma.sectionEnrollment.create({
    data: { sectionId: section.id, studentId: student.id, joinedAt: new Date("2030-09-01") },
  });
  const task = await prisma.academicTask.create({
    data: { sectionId: section.id, title: "Practical", type: "SUMMATIVE", maxScore: 10, published: true },
  });
  await prisma.taskSubmission.create({
    data: { taskId: task.id, studentId: student.id, status: "SUBMITTED", submittedAt: new Date() },
  });
  const marked = await call("/api/academic", {
    cookie: adminCookie,
    method: "POST",
    body: {
      action: "record-score",
      sectionId: section.id,
      taskId: task.id,
      studentId: student.id,
      score: 8,
      comment: null,
    },
  });
  assert.equal(marked.status, 200);
  assert.equal(marked.data.gradeLabel, "Secure");

  const refused = await gradingCommand({ action: "save", ...key, rules });
  assert.equal(refused.status, 409);
  assert.match(refused.error, /Marks exist/);
  assert.equal((await schemesOf("DP"))[0].frozen, true);

  const next = await yearNamed("2032-2033");
  const copy = { action: "copy", programmeId, academicYearId: next, fromAcademicYearId: academicYearId };
  assert.equal((await gradingCommand(copy)).status, 201);
  const later = (await schemesOf("DP")).find((scheme) => scheme.academicYearId === next);
  assert.deepEqual([later.rules.scales[0].name, later.frozen], ["School scale", false]);
});
