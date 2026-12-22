import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { SignJWT } from "jose";
import fs from "node:fs";

const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
if (!/^edupro_campus_test_[a-f0-9]{12}$/.test(database)) throw new Error("Use a dedicated campus test database.");
const base = process.env.BASE ?? "http://127.0.0.1:31765";
const env = Object.fromEntries(
  fs
    .readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .filter((line) => line.includes("="))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i), line.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const prisma = new PrismaClient();
let school, first, admin, campusAdmin, teacher, student, parent, outsider;

async function cookieFor(user, campus = "all") {
  const payload = {
    uid: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    schoolId: user.schoolId,
    campusId: user.campusId,
    profileId: user.teacher?.id ?? user.student?.id ?? user.parent?.id ?? null,
  };
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(env.AUTH_SECRET));
  return `edupro_session=${token}; edupro_campus=${campus}`;
}

async function get(path, cookie) {
  const response = await fetch(base + path, { headers: { cookie }, redirect: "manual" });
  assert.equal(response.status, 200, `GET ${path}`);
  return response.text();
}

async function post(path, cookie, html, marker, values, expected = /saved=1/, status = 303, headers = {}) {
  const end = html.indexOf(`name="${marker}"`);
  assert.notEqual(end, -1, `Missing ${marker}`);
  const start = html.lastIndexOf("<form", end);
  const inputs = [...html.slice(start, end).matchAll(/<input[^>]*name="(\$ACTION_[^"]+)"[^>]*>/g)];
  assert.ok(inputs.length, `Missing action for ${marker}`);
  const data = new FormData();
  for (const [tag, name] of inputs) {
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
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) data.append(key, String(item));
  }
  const response = await fetch(base + path, {
    method: "POST",
    headers: { cookie, ...headers },
    body: data,
    redirect: "manual",
  });
  assert.equal(response.status, status, `POST ${path}`);
  assert.match(response.headers.get("location") ?? "", expected);
  return response;
}

before(async () => {
  admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin1@sample.school" } });
  school = await prisma.school.findUniqueOrThrow({ where: { id: admin.schoolId } });
  const campuses = await prisma.campus.findMany({
    where: { schoolId: school.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  [first] = campuses;
  assert.ok(first);
  campusAdmin = await prisma.user.findFirstOrThrow({
    where: { schoolId: school.id, campusId: first.id, role: "CAMPUS_ADMIN" },
  });
  teacher = await prisma.teacher.findFirstOrThrow({ where: { campusId: first.id }, include: { user: true } });
  parent = await prisma.parent.findFirstOrThrow({
    where: { campusId: first.id },
    include: { user: { include: { parent: true } } },
  });
  student = await prisma.student.findFirstOrThrow({
    where: { campusId: first.id },
    include: { user: { include: { student: true } } },
  });
  const another = await prisma.student.findFirstOrThrow({ where: { campusId: first.id, id: { not: student.id } } });
  await prisma.student.update({
    where: { id: student.id },
    data: { parentId: parent.id, code: "TRANSFER-TEST-UNIQUE" },
  });
  await prisma.student.update({ where: { id: another.id }, data: { parentId: parent.id } });
  outsider = await prisma.school.create({ data: { name: "Other School Secret" } });
  const outsideCampus = await prisma.campus.create({
    data: { schoolId: outsider.id, name: "Other Campus Secret", code: "OUT" },
  });
  const outsideGrade = await prisma.grade.create({ data: { campusId: outsideCampus.id, level: 1, name: "Outside" } });
  const outsideClass = await prisma.class.create({
    data: { campusId: outsideCampus.id, gradeId: outsideGrade.id, name: "Outside" },
  });
  const outsideUser = await prisma.user.create({
    data: {
      schoolId: outsider.id,
      campusId: outsideCampus.id,
      name: "Other Student Secret",
      email: "other-student@test.invalid",
      passwordHash: "unused",
      role: "STUDENT",
    },
  });
  await prisma.student.create({
    data: {
      userId: outsideUser.id,
      campusId: outsideCampus.id,
      code: "OUT-1",
      gradeId: outsideGrade.id,
      classId: outsideClass.id,
    },
  });
  await prisma.transaction.create({
    data: {
      campusId: outsideCampus.id,
      type: "INCOME",
      category: "Other Transaction Secret",
      amount: 99,
      date: new Date(),
    },
  });
});

after(async () => prisma.$disconnect());

test("branch administrators cannot create or edit other administrators", async () => {
  const globalCookie = await cookieFor(admin, first.id);
  const limited = await prisma.user.create({
    data: {
      name: "First Branch Administrator",
      email: "first-branch@test.invalid",
      passwordHash: "unused",
      role: "CAMPUS_ADMIN",
      schoolId: school.id,
      campusId: first.id,
    },
  });
  const limitedCookie = await cookieFor(limited, first.id);
  const branchForm = await get("/users/new", limitedCookie);
  assert.doesNotMatch(branchForm, /value="CAMPUS_ADMIN"/);
  await post(
    "/users/new",
    limitedCookie,
    branchForm,
    "role",
    {
      name: "Unauthorized Branch Admin",
      email: "unauthorized@test.invalid",
      password: "password123",
      role: "CAMPUS_ADMIN",
      active: "on",
    },
    /error=/,
  );
  assert.equal(await prisma.user.count({ where: { email: "unauthorized@test.invalid" } }), 0);
  const editResponse = await fetch(`${base}/users/${campusAdmin.id}/edit`, {
    headers: { cookie: limitedCookie },
    redirect: "manual",
  });
  assert.equal(editResponse.status, 404);
  const globalEdit = await get(`/users/${limited.id}/edit`, globalCookie);
  await post(
    `/users/${limited.id}/edit`,
    limitedCookie,
    globalEdit,
    "role",
    {
      name: "Unauthorized Rename",
      email: limited.email,
      role: "STAFF",
      active: "on",
    },
    /error=/,
  );
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: limited.id } })).role, "CAMPUS_ADMIN");
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: limited.id } })).name, limited.name);
});

test("school contact information is saved on the school's single campus", async () => {
  const cookie = await cookieFor(admin);
  const html = await get("/admin/campus-settings", cookie);
  assert.doesNotMatch(html, /Instruction language|Programme availability|Staff campus access/);
  await post(
    "/admin/campus-settings",
    cookie,
    html,
    "principal",
    { name: first.name, city: "Single Campus City" },
    /saved=1/,
  );
  assert.equal(
    (await prisma.campus.findUniqueOrThrow({ where: { id: first.id } })).settings.city,
    "Single Campus City",
  );
});

test("users can edit only their own profile and must confirm email changes", async () => {
  const path = "/profile";
  const teacherCookie = await cookieFor({ ...teacher.user, teacher: { id: teacher.id } }, first.id);
  const html = await get(path, teacherCookie);
  assert.match(html, /My Profile/);
  assert.match(html, /My Profile<\/a>/);
  assert.match(html, /Log out/);
  const guest = await fetch(base + path, { redirect: "manual" });
  assert.equal(guest.status, 307);
  assert.match(guest.headers.get("location") ?? "", /\/login/);

  const original = await prisma.user.findUniqueOrThrow({ where: { id: teacher.userId } });
  try {
    await post(
      path,
      teacherCookie,
      html,
      "name",
      {
        name: "Changed Teacher",
        email: "new-teacher@test.invalid",
        currentPassword: "wrong",
        userId: admin.id,
      },
      /error=/,
    );
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: teacher.userId } })).email, original.email);
    await post(
      path,
      teacherCookie,
      html,
      "name",
      {
        name: "Changed Teacher",
        email: admin.email,
        currentPassword: "Password123!",
      },
      /error=/,
    );
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: teacher.userId } })).email, original.email);
    await post(path, teacherCookie, html, "name", {
      name: "Changed Teacher",
      email: "NEW-TEACHER@test.invalid",
      currentPassword: "Password123!",
      userId: admin.id,
      role: "SUPER_ADMIN",
    });
    const updated = await prisma.user.findUniqueOrThrow({ where: { id: teacher.userId } });
    assert.equal(updated.name, "Changed Teacher");
    assert.equal(updated.email, "new-teacher@test.invalid");
    assert.equal(updated.role, original.role);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).name, admin.name);
    assert.match(await get(path, teacherCookie), /new-teacher@test\.invalid/);
    const login = await (await fetch(`${base}/login?school=${school.id}`)).text();
    const signedIn = await post(
      "/login",
      "",
      login,
      "schoolId",
      {
        schoolId: school.id,
        email: updated.email,
        password: "Password123!",
      },
      /\/$/,
    );
    assert.match(signedIn.headers.get("set-cookie") ?? "", /edupro_session=/);
    const latest = await get(path, teacherCookie);
    await post(path, teacherCookie, latest, "name", { name: "Name Only", email: updated.email });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: teacher.userId } })).name, "Name Only");
  } finally {
    await prisma.user.update({ where: { id: teacher.userId }, data: { name: original.name, email: original.email } });
  }
});

test("school theme switching is global-admin only, isolated and applied to login", async () => {
  const globalCookie = await cookieFor(admin);
  const limitedCookie = await cookieFor(campusAdmin);
  const path = "/admin/settings/school";
  const initial = await get(path, globalCookie);
  assert.match(initial, /School theme/);
  const denied = await fetch(base + path, { headers: { cookie: limitedCookie }, redirect: "manual" });
  assert.equal(denied.status, 307);
  await post(path, limitedCookie, initial, "theme", { theme: "purple" }, /denied=1/, 307);
  assert.notEqual((await prisma.school.findUniqueOrThrow({ where: { id: school.id } })).settings.theme, "purple");
  await post(path, globalCookie, initial, "theme", { theme: "invalid" }, /error=/);
  assert.notEqual((await prisma.school.findUniqueOrThrow({ where: { id: school.id } })).settings.theme, "invalid");

  await post(path, globalCookie, initial, "theme", { theme: "purple" }, /themeSaved=1/);
  assert.equal((await prisma.school.findUniqueOrThrow({ where: { id: school.id } })).settings.theme, "purple");
  assert.notEqual((await prisma.school.findUniqueOrThrow({ where: { id: outsider.id } })).settings.theme, "purple");
  assert.match(await get("/", globalCookie), /theme-purple/);
  assert.match(await get("/students", limitedCookie), /theme-purple/);
  assert.match(await (await fetch(`${base}/login?school=${school.id}`)).text(), /theme-purple/);
  assert.doesNotMatch(
    (await (await fetch(`${base}/login?school=${outsider.id}`)).text()).split("</main>")[0],
    /class="[^"]*theme-purple/,
  );

  const login = await (await fetch(`${base}/login?school=${school.id}`)).text();
  await post(
    "/login",
    "",
    login,
    "schoolId",
    {
      schoolId: school.id,
      email: admin.email,
      password: "incorrect",
    },
    /error=invalid/,
  );
  const loggedIn = await post(
    "/login",
    "",
    login,
    "schoolId",
    {
      schoolId: school.id,
      email: admin.email,
      password: "Password123!",
    },
    /\/$/,
  );
  assert.match(loggedIn.headers.get("set-cookie") ?? "", /edupro_session=/);

  const themedSettings = await get(path, globalCookie);
  await post(path, globalCookie, themedSettings, "theme", { theme: "classic" }, /themeSaved=1/);
  assert.equal((await prisma.school.findUniqueOrThrow({ where: { id: school.id } })).settings.theme, "classic");
  assert.doesNotMatch((await get("/", globalCookie)).split("</main>")[0], /class="[^"]*theme-purple/);
});

test("school-wide views never include another school's records", async () => {
  const cookie = await cookieFor(admin);
  assert.doesNotMatch(await get("/admin/finance", cookie), /Other Transaction Secret/);
  assert.doesNotMatch(await get("/students", cookie), /Other Student Secret/);
});

test("role changes and account disabling invalidate existing sessions", async () => {
  const user = await prisma.user.create({
    data: {
      name: "Temporary Global Admin",
      email: "temporary-global@test.invalid",
      passwordHash: "unused",
      role: "SUPER_ADMIN",
      schoolId: school.id,
    },
  });
  const cookie = await cookieFor(user);
  await prisma.user.update({ where: { id: user.id }, data: { role: "CAMPUS_ADMIN", campusId: first.id } });
  const response = await fetch(`${base}/admin/settings`, { headers: { cookie }, redirect: "manual" });
  assert.equal(response.status, 307);
  assert.match(response.headers.get("location") ?? "", /\/api\/logout/);
  const logout = await fetch(`${base}/api/logout?reason=permissions`, { headers: { cookie }, redirect: "manual" });
  assert.equal(logout.status, 303);
  assert.match(logout.headers.get("location") ?? "", /login\?error=permissions/);
  assert.match(logout.headers.get("set-cookie") ?? "", /edupro_session=;/);
  const current = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  const currentCookie = await cookieFor(current, first.id);
  await prisma.user.update({ where: { id: user.id }, data: { active: false } });
  const disabled = await fetch(`${base}/students`, { headers: { cookie: currentCookie }, redirect: "manual" });
  assert.equal(disabled.status, 307);
  assert.match(disabled.headers.get("location") ?? "", /\/api\/logout/);
});

test("sign-in is protected against framing, off-site redirects and header-rotating guesses", async () => {
  const response = await fetch(`${base}/login`, { redirect: "manual" });
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  const login = await response.text();

  const signedIn = { schoolId: school.id, email: admin.email, password: "Password123!", next: "/\\outside.invalid/x" };
  await post("/login", "", login, "email", signedIn, /^\/$/);

  const guess = { schoolId: school.id, email: `guess-${Date.now()}@test.invalid`, password: "wrong" };
  for (let i = 1; i <= 11; i++) {
    const expected = i <= 10 ? /error=invalid/ : /error=locked/;
    await post("/login", "", login, "email", guess, expected, 303, { "x-forwarded-for": `10.0.0.${i}` });
  }
});

test("searching the archived student list stays on the archived list", async () => {
  const cookie = await cookieFor(admin);
  const status = /<input[^>]*name="status"[^>]*value="archived"/;
  assert.match(await get("/students?status=archived", cookie), status);
  assert.doesNotMatch(await get("/students", cookie), status);
});

test("records of campuses other than the school's single campus stay hidden", async () => {
  const hidden = await prisma.campus.create({ data: { schoolId: school.id, name: "Hidden campus", code: "HIDDEN" } });
  const hiddenGrade = await prisma.grade.create({ data: { campusId: hidden.id, level: 1, name: "Hidden grade" } });
  const hiddenClass = await prisma.class.create({
    data: { campusId: hidden.id, gradeId: hiddenGrade.id, name: "hiddenprivate-SECRET-CLASS" },
  });
  const hiddenUser = await prisma.user.create({
    data: {
      name: "hiddenprivate-SECRET-STUDENT",
      email: "hiddenprivate-student@test.invalid",
      passwordHash: "unused",
      role: "STUDENT",
      schoolId: school.id,
      campusId: hidden.id,
    },
  });
  await prisma.student.create({
    data: {
      userId: hiddenUser.id,
      campusId: hidden.id,
      code: "HIDDEN-1",
      gradeId: hiddenGrade.id,
      classId: hiddenClass.id,
    },
  });
  await Promise.all([
    prisma.event.create({
      data: {
        campusId: hidden.id,
        title: "hiddenprivate-SECRET-EVENT",
        description: "",
        startTime: new Date("2099-01-01"),
        endTime: new Date("2099-01-02"),
      },
    }),
    prisma.announcement.create({
      data: {
        campusId: hidden.id,
        title: "hiddenprivate-SECRET-ANNOUNCEMENT",
        description: "",
        date: new Date("2099-01-01"),
      },
    }),
    prisma.transaction.create({
      data: {
        campusId: hidden.id,
        type: "INCOME",
        category: "hiddenprivate-SECRET-FINANCE",
        amount: 123,
        date: new Date("2099-01-01"),
      },
    }),
  ]);
  const cookie = await cookieFor(admin);
  for (const route of ["students", "classes", "events", "announcements"]) {
    assert.doesNotMatch(await get(`/${route}?q=hiddenprivate`, cookie), /SECRET-/, route);
  }
  assert.doesNotMatch(await get("/admin/finance", cookie), /SECRET-FINANCE/);
});

test("archiving preserves history, limits access and restores the previous login state", async () => {
  const code = "TRANSFER-TEST-UNIQUE";
  const exam = await prisma.exam.findFirstOrThrow({ where: { campusId: first.id } });
  const result = await prisma.result.create({
    data: { campusId: first.id, studentId: student.id, examId: exam.id, score: 41 },
  });
  const record = await prisma.attendance.create({
    data: { campusId: first.id, studentId: student.id, date: new Date("2099-12-30T00:00:00Z"), present: true },
  });
  const globalCookie = await cookieFor(admin, first.id);
  const oldStudentCookie = await cookieFor(student.user, first.id);
  const page = await get(`/students?q=${code}`, globalCookie);
  await post("/students", globalCookie, page, `archive-${student.id}`, {}, /status=archived/);
  const archived = await prisma.student.findUniqueOrThrow({ where: { id: student.id }, include: { user: true } });
  assert.ok(archived.archivedAt);
  assert.equal(archived.user.active, false);
  await assert.rejects(prisma.user.update({ where: { id: student.userId }, data: { active: true } }));
  assert.ok(await prisma.result.findUnique({ where: { id: result.id } }));
  assert.ok(await prisma.attendance.findUnique({ where: { id: record.id } }));
  await assert.rejects(prisma.user.delete({ where: { id: student.userId } }), { code: "P2003" });
  await assert.rejects(prisma.student.delete({ where: { id: student.id } }), { code: "P2003" });
  await assert.rejects(prisma.exam.delete({ where: { id: exam.id } }), { code: "P2003" });
  assert.doesNotMatch(await get(`/students?q=${code}`, globalCookie), new RegExp(student.user.name));
  const resultForm = await get("/results/new", globalCookie);
  await post(
    "/results/new",
    globalCookie,
    resultForm,
    "score",
    { studentId: student.id, examId: exam.id, score: 40 },
    /error=/,
  );
  const userForm = await get(`/users/${student.userId}/edit`, globalCookie);
  await post(
    `/users/${student.userId}/edit`,
    globalCookie,
    userForm,
    "email",
    { name: student.user.name, email: student.user.email, role: "STAFF", active: "on" },
    /error=/,
  );
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: student.userId } })).active, false);
  const parentCookie = await cookieFor(parent.user);
  const parentPage = await get(`/students/${student.id}`, parentCookie);
  assert.match(parentPage, /Archived student/);
  assert.match(await get(`/results?q=${encodeURIComponent(exam.title)}`, parentCookie), /41\s*\/\s*\d+/);
  assert.match(await get(`/attendance?q=${encodeURIComponent(student.user.name)}`, parentCookie), /2099-12-30/);
  const studentResponse = await fetch(`${base}/students/${student.id}`, {
    headers: { cookie: oldStudentCookie },
    redirect: "manual",
  });
  assert.equal(studentResponse.status, 307);
  assert.match(studentResponse.headers.get("location") ?? "", /\/api\/logout/);
  const login = await get("/login", "");
  await post(
    "/login",
    "",
    login,
    "email",
    {
      schoolId: school.id,
      email: student.user.email,
      password: "Password123!",
    },
    /error=invalid/,
  );
  const archivedPage = await get(`/students?status=archived&q=${code}`, globalCookie);
  await post("/students", globalCookie, archivedPage, `restore-${student.id}`, {}, /status=active/);
  const restored = await prisma.student.findUniqueOrThrow({ where: { id: student.id }, include: { user: true } });
  assert.equal(restored.archivedAt, null);
  assert.equal(restored.user.active, true);

  await prisma.user.update({ where: { id: student.userId }, data: { active: false } });
  const activePage = await get(`/students?q=${code}`, globalCookie);
  await post("/students", globalCookie, activePage, `archive-${student.id}`, {}, /status=archived/);
  const archivedAgain = await get(`/students?status=archived&q=${code}`, globalCookie);
  await post("/students", globalCookie, archivedAgain, `restore-${student.id}`, {}, /status=active/);
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: student.userId } })).active, false);
  await prisma.user.update({ where: { id: student.userId }, data: { active: true } });
});
