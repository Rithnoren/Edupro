import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { SignJWT } from "jose";
import fs from "node:fs";

const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
if (!/^edupro_tenancy_test_[a-f0-9]{12}$/.test(database)) throw new Error("Use a dedicated tenancy test database.");
const base = process.env.BASE ?? "http://127.0.0.1:31769";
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
const key = new TextEncoder().encode(env.AUTH_SECRET);
const prisma = new PrismaClient();
const run = Date.now();
let school,
  org1,
  pp,
  sr,
  admin,
  ppAdmin,
  teacherUser,
  groupAdmin,
  secondSchool,
  secondCampus,
  otherSchool,
  otherCampus,
  otherAdmin;

const sign = (payload) => new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(key);
const session = (user, profileId = null) =>
  sign({
    uid: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    schoolId: user.schoolId,
    campusId: user.campusId,
    profileId,
  });
const context = (user, campus, role = user.role) =>
  sign({ uid: user.id, campusId: campus.id, schoolId: campus.schoolId, role });
const cookie = async (user, campus, profileId = null, role) =>
  `edupro_session=${await session(user, profileId)}${campus ? `; edupro_context=${await context(user, campus, role)}` : ""}`;

const get = (path, cookies) => fetch(base + path, { headers: { cookie: cookies }, redirect: "manual" });
const post = (path, cookies, body, headers = {}) =>
  fetch(base + path, {
    method: "POST",
    redirect: "manual",
    body: JSON.stringify(body),
    headers: { cookie: cookies, "content-type": "application/json", origin: base, ...headers },
  });
const json = async (response) => ({ status: response.status, ...(await response.json()) });
const settings = async (cookies, campusId) =>
  Object.fromEntries(
    (await json(await get(`/api/v1/settings?campusId=${campusId}`, cookies))).data.settings.map((s) => [s.key, s]),
  );

before(async () => {
  admin = await prisma.user.findUniqueOrThrow({ where: { email: "admin1@sample.school" } });
  school = await prisma.school.findUniqueOrThrow({ where: { id: admin.schoolId } });
  org1 = school.organizationId;
  assert.ok(org1, "seeded school must have an organization");
  [pp, sr] = await prisma.campus.findMany({
    where: { schoolId: school.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  ppAdmin = await prisma.user.findUniqueOrThrow({ where: { email: "pp.admin@sample.school" } });
  teacherUser = await prisma.user.findUniqueOrThrow({
    where: { email: "teacher1@sample.school" },
    include: { teacher: true },
  });

  secondSchool = await prisma.school.create({ data: { name: "Group Second School", organizationId: org1 } });
  secondCampus = await prisma.campus.create({ data: { schoolId: secondSchool.id, name: "Second Campus", code: "B2" } });
  groupAdmin = await prisma.user.create({
    data: {
      name: "Group Admin",
      email: `group-admin-${run}@test.invalid`,
      passwordHash: "unused",
      role: "SUPER_ADMIN",
      schoolId: school.id,
    },
  });
  await prisma.roleAssignment.create({
    data: {
      userId: groupAdmin.id,
      role: "SUPER_ADMIN",
      scope: "ORGANIZATION",
      organizationId: org1,
      scopeKey: `ORGANIZATION:${org1}`,
    },
  });

  otherSchool = await prisma.school.create({ data: { name: "Other Group Secret School" } });
  otherCampus = await prisma.campus.create({
    data: { schoolId: otherSchool.id, name: "Other Group Secret Campus", code: "OG" },
  });
  otherAdmin = await prisma.user.create({
    data: {
      name: "Other Admin",
      email: `other-admin-${run}@test.invalid`,
      passwordHash: "unused",
      role: "SUPER_ADMIN",
      schoolId: otherSchool.id,
    },
  });
});

after(async () => prisma.$disconnect());

test("schools created without an organization get their own and audit rows inherit it", async () => {
  assert.ok(otherSchool.organizationId);
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: otherSchool.organizationId } });
  assert.equal(org.name, otherSchool.name);
  assert.notEqual(otherSchool.organizationId, org1);
  const row = await prisma.auditLog.create({ data: { schoolId: school.id, action: "probe", entity: "probe" } });
  assert.equal(row.organizationId, org1);
});

test("the database rejects inconsistent role assignments", async () => {
  const assignmentUser = await prisma.user.create({
    data: {
      name: "Assignment validation user",
      email: `assignment-validation-${run}@test.invalid`,
      passwordHash: "unused",
      role: "TEACHER",
      schoolId: school.id,
      campusId: pp.id,
    },
  });
  const bad = (data) =>
    assert.rejects(prisma.roleAssignment.create({ data: { role: "TEACHER", userId: assignmentUser.id, ...data } }));
  await bad({
    scope: "SCHOOL",
    organizationId: otherSchool.organizationId,
    schoolId: school.id,
    scopeKey: `SCHOOL:${school.id}`,
  });
  await bad({
    scope: "CAMPUS",
    organizationId: org1,
    schoolId: school.id,
    campusId: otherCampus.id,
    scopeKey: `CAMPUS:${otherCampus.id}`,
  });
  await bad({ scope: "CAMPUS", organizationId: org1, schoolId: school.id, scopeKey: `CAMPUS:${pp.id}` });
  await bad({ scope: "SCHOOL", organizationId: org1, schoolId: school.id, scopeKey: "SCHOOL:wrong" });
  const ok = {
    role: "TEACHER",
    userId: assignmentUser.id,
    scope: "CAMPUS",
    organizationId: org1,
    schoolId: school.id,
    campusId: pp.id,
    scopeKey: `CAMPUS:${pp.id}`,
  };
  const created = await prisma.roleAssignment.create({ data: ok });
  await assert.rejects(prisma.roleAssignment.create({ data: ok }));
  await prisma.roleAssignment.delete({ where: { id: created.id } });
  await prisma.school.update({ where: { id: secondSchool.id }, data: { organizationId: otherSchool.organizationId } });
  await prisma.roleAssignment.create({
    data: {
      userId: groupAdmin.id,
      role: "SUPER_ADMIN",
      scope: "SCHOOL",
      organizationId: otherSchool.organizationId,
      schoolId: secondSchool.id,
      scopeKey: `SCHOOL:${secondSchool.id}`,
    },
  });
  await assert.rejects(prisma.school.update({ where: { id: secondSchool.id }, data: { organizationId: org1 } }));
  await prisma.roleAssignment.deleteMany({ where: { userId: groupAdmin.id, scope: "SCHOOL" } });
  await prisma.school.update({ where: { id: secondSchool.id }, data: { organizationId: org1 } });
});

test("revoked managed assignments never restore legacy access, including after deletion", async () => {
  const user = await prisma.user.create({
    data: {
      name: "Revocation test",
      email: `revocation-${run}@test.invalid`,
      passwordHash: "unused",
      role: "SUPER_ADMIN",
      schoolId: school.id,
    },
  });
  const cookies = await cookie(user, pp);
  const contexts = async () => (await json(await get("/api/v1/me/contexts", cookies))).data.contexts;
  assert.deepEqual((await contexts()).map((c) => c.campusId).sort(), [pp.id, sr.id].sort());

  const assignment = await prisma.roleAssignment.create({
    data: {
      userId: user.id,
      role: "CAMPUS_ADMIN",
      scope: "CAMPUS",
      organizationId: org1,
      schoolId: school.id,
      campusId: pp.id,
      scopeKey: `CAMPUS:${pp.id}`,
    },
  });
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).managedRoleAssignments, true);
  assert.deepEqual(
    (await contexts()).map((c) => [c.campusId, c.role]),
    [[pp.id, "CAMPUS_ADMIN"]],
  );
  await prisma.roleAssignment.update({ where: { id: assignment.id }, data: { active: false } });
  assert.deepEqual(await contexts(), []);
  assert.equal((await post("/api/v1/me/contexts", cookies, { campusId: pp.id })).status, 403);
  assert.match((await get("/", cookies)).headers.get("location") ?? "", /reason=permissions/);
  assert.match(
    (await get(`/api/v1/settings?campusId=${pp.id}`, cookies)).headers.get("location") ?? "",
    /reason=permissions/,
  );

  await prisma.roleAssignment.delete({ where: { id: assignment.id } });
  assert.deepEqual(await contexts(), []);
  await assert.rejects(prisma.user.update({ where: { id: user.id }, data: { managedRoleAssignments: false } }));
  assert.deepEqual(await contexts(), []);

  await prisma.roleAssignment.create({
    data: {
      userId: user.id,
      role: "CAMPUS_ADMIN",
      scope: "CAMPUS",
      organizationId: org1,
      schoolId: school.id,
      campusId: sr.id,
      scopeKey: `CAMPUS:${sr.id}`,
    },
  });
  assert.deepEqual(
    (await contexts()).map((c) => c.campusId),
    [sr.id],
  );
  assert.equal((await post("/api/v1/me/contexts", cookies, { campusId: pp.id })).status, 403);
});

test("guardian links independently grant parent access to linked campuses, but not to inactive accounts", async () => {
  const parentUser = await prisma.user.create({
    data: {
      name: "Multi-campus parent",
      email: `multi-campus-parent-${run}@test.invalid`,
      passwordHash: "unused",
      role: "PARENT",
      schoolId: school.id,
      campusId: pp.id,
      parent: { create: { campusId: pp.id } },
    },
    include: { parent: true },
  });
  const children = await Promise.all(
    [pp, sr].map((campus) => prisma.student.findFirstOrThrow({ where: { campusId: campus.id } })),
  );
  const unrelated = await prisma.student.findFirstOrThrow({
    where: { campusId: pp.id, id: { not: children[0].id } },
  });
  const assignment = await prisma.roleAssignment.create({
    data: {
      userId: parentUser.id,
      role: "PARENT",
      scope: "CAMPUS",
      organizationId: org1,
      schoolId: school.id,
      campusId: pp.id,
      scopeKey: `CAMPUS:${pp.id}`,
      active: false,
    },
  });
  for (const child of children) {
    await prisma.studentGuardian.create({
      data: {
        studentId: child.id,
        studentUserId: child.userId,
        parentId: parentUser.parent.id,
        parentUserId: parentUser.id,
        schoolId: school.id,
      },
    });
  }
  const cookies = await cookie(parentUser);
  const contexts = async () => (await json(await get("/api/v1/me/contexts", cookies))).data.contexts;
  assert.deepEqual((await contexts()).map((c) => c.campusId).sort(), [pp.id, sr.id].sort());
  assert.ok((await contexts()).every((c) => c.role === "PARENT"));
  assert.equal((await post("/api/v1/me/contexts", cookies, { campusId: sr.id })).status, 200);
  assert.equal((await post("/api/v1/me/contexts", cookies, { campusId: otherCampus.id })).status, 403);
  for (let i = 0; i < children.length; i++) {
    const response = await get("/students", await cookie(parentUser, [pp, sr][i], parentUser.parent.id));
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes(children[i].code));
    assert.ok(!html.includes(children[1 - i].code));
    assert.ok(!html.includes(unrelated.code));
  }
  await prisma.roleAssignment.delete({ where: { id: assignment.id } });
  assert.deepEqual((await contexts()).map((c) => c.campusId).sort(), [pp.id, sr.id].sort());
  await prisma.user.update({ where: { id: parentUser.id }, data: { active: false } });
  assert.deepEqual(await contexts(), []);
  assert.equal((await post("/api/v1/me/contexts", cookies, { campusId: pp.id })).status, 403);
});

test("a user with several campuses must choose one and only sees their own organization", async () => {
  const cookies = await cookie(admin);
  const home = await get("/", cookies);
  assert.ok([303, 307].includes(home.status));
  assert.match(home.headers.get("location") ?? "", /\/select-context/);
  const html = await (await get("/select-context", cookies)).text();
  assert.match(html, /Choose a campus/);
  assert.match(html, /Phnom Penh Main Campus/);
  assert.match(html, /Siem Reap Campus/);
  assert.doesNotMatch(html, /Other Group Secret|Second Campus/);
  const list = await json(await get("/api/v1/me/contexts", cookies));
  assert.deepEqual(list.data.contexts.map((c) => c.campusId).sort(), [pp.id, sr.id].sort());
  assert.equal(list.data.activeContext, null);
});

test("selecting a campus sets the context, drives the data and is audited", async () => {
  const cookies = await cookie(admin);
  const chosen = await post("/api/v1/me/contexts", cookies, { campusId: sr.id });
  assert.equal(chosen.status, 200);
  const header = chosen.headers.getSetCookie().find((c) => c.startsWith("edupro_context="));
  assert.ok(header && /HttpOnly/i.test(header));
  const withContext = `${cookies}; ${header.split(";")[0]}`;
  assert.equal((await get("/", withContext)).status, 200);
  assert.match(await (await get("/admin/campus-settings", withContext)).text(), /value="Siem Reap Campus"/);
  const switched = `${cookies}; edupro_context=${await context(admin, pp)}`;
  assert.match(await (await get("/admin/campus-settings", switched)).text(), /value="Phnom Penh Main Campus"/);
  assert.ok(
    await prisma.auditLog.findFirst({
      where: { action: "select-context", userId: admin.id, campusId: sr.id, organizationId: org1 },
    }),
  );
  const me = await json(await get("/api/v1/me", withContext));
  assert.equal(me.data.activeContext.campusId, sr.id);
  assert.match(await (await get("/", withContext)).text(), /Switch campus/);
});

test("campuses outside the user's assignments cannot be selected, even with a forged id", async () => {
  const cookies = await cookie(admin);
  for (const campusId of [otherCampus.id, secondCampus.id, "nonsense"]) {
    assert.equal((await post("/api/v1/me/contexts", cookies, { campusId })).status, 403, campusId);
  }
  assert.equal(
    (await post("/api/v1/me/contexts", cookies, { campusId: sr.id }, { origin: "http://evil.example" })).status,
    403,
  );
  assert.equal((await post("/api/v1/me/contexts", cookies, { campusId: 5 })).status, 400);
  const foreign = `${cookies}; edupro_context=${await context(admin, otherCampus)}`;
  const home = await get("/", foreign);
  assert.match(home.headers.get("location") ?? "", /select-context/);
  const other = await cookie(otherAdmin);
  const mine = await json(await get("/api/v1/me/contexts", other));
  assert.deepEqual(
    mine.data.contexts.map((c) => c.campusId),
    [otherCampus.id],
  );
  assert.equal((await post("/api/v1/me/contexts", other, { campusId: pp.id })).status, 403);
  assert.doesNotMatch(
    await (
      await get("/admin/campus-settings", `${other}; edupro_context=${await context(otherAdmin, otherCampus)}`)
    ).text(),
    /Phnom Penh|Siem Reap/,
  );
});

test("a single-context user skips the selector and a forged role in the cookie is not trusted", async () => {
  const bare = await cookie(ppAdmin);
  assert.equal((await get("/", bare)).status, 200);
  assert.doesNotMatch(await (await get("/", bare)).text(), /Switch campus/);
  assert.equal((await get("/select-context", bare)).headers.get("location"), "/");
  // Middleware only sees the cookie's role; the database role still decides.
  const forged = `${bare}; edupro_context=${await context(ppAdmin, pp, "SUPER_ADMIN")}`;
  const denied = await get("/admin/settings", forged);
  assert.match(denied.headers.get("location") ?? "", /denied=1/);
  assert.equal((await get("/admin/campus-settings", forged)).status, 200);
});

test("an organization admin reaches campuses of several schools and the school follows the selection", async () => {
  const cookies = await cookie(groupAdmin);
  const list = await json(await get("/api/v1/me/contexts", cookies));
  const ids = list.data.contexts.map((c) => c.campusId);
  for (const id of [pp.id, sr.id, secondCampus.id]) assert.ok(ids.includes(id), id);
  assert.ok(!ids.includes(otherCampus.id), "another organization's campus must not appear");
  assert.ok(list.data.contexts.every((c) => c.role === "SUPER_ADMIN" && c.scope === "ORGANIZATION"));
  const second = `${cookies}; edupro_context=${await context(groupAdmin, secondCampus)}`;
  const me = await json(await get("/api/v1/me", second));
  assert.equal(me.data.activeContext.schoolId, secondSchool.id);
  const secondHtml = await (await get("/teachers", second)).text();
  assert.equal(secondHtml.includes("TCH-001"), false);
  const firstHtml = await (
    await get("/teachers", `${cookies}; edupro_context=${await context(groupAdmin, pp)}`)
  ).text();
  assert.equal(firstHtml.includes("TCH-001"), true);
  assert.equal((await get("/profile", second)).status, 200);
});

test("inactive campuses are shown as unavailable and cannot be entered", async () => {
  await prisma.campus.update({ where: { id: sr.id }, data: { active: false } });
  try {
    const cookies = await cookie(admin);
    const list = await json(await get("/api/v1/me/contexts", cookies));
    assert.equal(list.data.contexts.find((c) => c.campusId === sr.id).available, false);
    assert.equal((await post("/api/v1/me/contexts", cookies, { campusId: sr.id })).status, 403);
    const stale = `${cookies}; edupro_context=${await context(admin, sr)}`;
    assert.equal((await get("/", stale)).status, 200, "the only remaining campus is entered automatically");
    const me = await json(await get("/api/v1/me", stale));
    assert.equal(me.data.activeContext.campusId, pp.id);
  } finally {
    await prisma.campus.update({ where: { id: sr.id }, data: { active: true } });
  }
});

test("campus settings inherit the school default, can be overridden and reset, and branding stays locked", async () => {
  const adminCookie = (campus) => cookie(admin, campus);
  const srCookie = await adminCookie(sr);
  const ppCookie = await adminCookie(pp);
  for (const campus of [pp, sr]) {
    const rest = { ...(await prisma.campus.findUniqueOrThrow({ where: { id: campus.id } })).settings };
    delete rest.overrides;
    await prisma.campus.update({ where: { id: campus.id }, data: { settings: rest } });
  }
  await prisma.school.update({
    where: { id: school.id },
    data: { currency: "USD", settings: { ...(school.settings ?? {}), dayStart: "07:30", theme: "classic" } },
  });

  const before = await settings(srCookie, sr.id);
  assert.equal(before["locale.currency"].source, "school");
  assert.equal(before["calendar.dayStart"].value, "07:30");
  assert.equal(before["branding.primaryColor"].overridable, false);

  const set = await json(
    await post("/api/v1/settings", srCookie, {
      action: "set-override",
      campusId: sr.id,
      key: "locale.currency",
      value: "KHR",
    }),
  );
  assert.deepEqual([set.status, set.data.value, set.data.source], [200, "KHR", "campus"]);
  assert.equal((await settings(srCookie, sr.id))["locale.currency"].source, "campus");
  assert.equal((await settings(ppCookie, pp.id))["locale.currency"].value, "USD");
  const audit = await prisma.auditLog.findFirst({
    where: { entity: "campus-setting", entityId: "locale.currency", campusId: sr.id },
    orderBy: { createdAt: "desc" },
  });
  assert.deepEqual([audit.organizationId, audit.beforeJson.value, audit.afterJson.value], [org1, "USD", "KHR"]);

  await prisma.school.update({ where: { id: school.id }, data: { currency: "EUR" } });
  assert.equal((await settings(srCookie, sr.id))["locale.currency"].value, "KHR");
  assert.equal((await settings(ppCookie, pp.id))["locale.currency"].value, "EUR");

  const locked = await json(
    await post("/api/v1/settings", srCookie, {
      action: "set-override",
      campusId: sr.id,
      key: "branding.primaryColor",
      value: "#000000",
    }),
  );
  assert.equal(locked.status, 403);
  assert.equal(
    (
      await json(
        await post("/api/v1/settings", srCookie, {
          action: "set-override",
          campusId: sr.id,
          key: "entitlements.finance",
          value: false,
        }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await json(
        await post("/api/v1/settings", srCookie, { action: "clear-override", campusId: sr.id, key: "branding.theme" }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await json(
        await post("/api/v1/settings", srCookie, {
          action: "set-override",
          campusId: sr.id,
          key: "locale.currency",
          value: "euro",
        }),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await json(
        await post("/api/v1/settings", srCookie, { action: "set-override", campusId: sr.id, key: "nope", value: 1 }),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await json(
        await post("/api/v1/settings", srCookie, {
          action: "set-override",
          campusId: pp.id,
          key: "locale.currency",
          value: "KHR",
        }),
      )
    ).status,
    404,
  );
  const stored = (await prisma.campus.findUniqueOrThrow({ where: { id: sr.id } })).settings;
  assert.deepEqual(Object.keys(stored.overrides), ["locale.currency"]);

  await prisma.campus.update({
    where: { id: sr.id },
    data: { settings: { ...stored, overrides: { ...stored.overrides, "branding.primaryColor": "#111111" } } },
  });
  assert.equal((await settings(srCookie, sr.id))["branding.primaryColor"].source, "school");

  const cleared = await json(
    await post("/api/v1/settings", srCookie, { action: "clear-override", campusId: sr.id, key: "locale.currency" }),
  );
  assert.deepEqual([cleared.status, cleared.data.value, cleared.data.source], [200, "EUR", "school"]);
  assert.equal(
    typeof (await prisma.campus.findUniqueOrThrow({ where: { id: sr.id } })).settings.city,
    typeof stored.city,
    "other campus settings are preserved",
  );
});

test("only administrators of the campus can change its settings", async () => {
  const teacherCookie = await cookie(teacherUser, pp, teacherUser.teacher.id);
  const denied = await json(
    await post("/api/v1/settings", teacherCookie, {
      action: "set-override",
      campusId: pp.id,
      key: "calendar.dayStart",
      value: "09:00",
    }),
  );
  assert.equal(denied.status, 403);
  assert.equal((await settings(teacherCookie, pp.id))["calendar.dayStart"].source === "campus", false);
  const ppCookie = await cookie(ppAdmin, pp);
  const allowed = await json(
    await post("/api/v1/settings", ppCookie, {
      action: "set-override",
      campusId: pp.id,
      key: "calendar.dayStart",
      value: "09:00",
    }),
  );
  assert.equal(allowed.status, 200);
  assert.equal(
    (
      await json(
        await post("/api/v1/settings", ppCookie, {
          action: "set-override",
          campusId: sr.id,
          key: "calendar.dayStart",
          value: "09:00",
        }),
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await json(
        await post("/api/v1/settings", ppCookie, {
          action: "clear-override",
          campusId: pp.id,
          key: "calendar.dayStart",
        }),
      )
    ).status,
    200,
  );
});

// Next renders hidden $ACTION_* inputs for a server-action form; copy them like a browser would.
async function submitLogin(html, values) {
  const end = html.indexOf('name="email"');
  assert.notEqual(end, -1, "login form not found");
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
  return fetch(`${base}/login`, { method: "POST", body: data, redirect: "manual" });
}

test("the login page lists no schools, including on direct links, and accounts sign in with email alone", async () => {
  assert.ok((await prisma.organization.count()) > 1, "this test needs several organizations");
  const html = await (await fetch(`${base}/login`)).text();
  assert.doesNotMatch(html, /name="schoolId"|Other Group Secret|Group Second School|Schoolama International School/);

  const linked = await (await fetch(`${base}/login?school=${school.id}`)).text();
  assert.doesNotMatch(linked, /name="schoolId"|Schoolama International School|Other Group Secret|Group Second School/);
  assert.doesNotMatch(await (await fetch(`${base}/login?school=nonsense`)).text(), /Schoolama International School/);

  // A fresh account per run: failed sign-ins are rate limited per email.
  const loginEmail = `login-${run}@test.invalid`;
  await prisma.user.create({
    data: {
      name: "Login User",
      email: loginEmail,
      passwordHash: await bcrypt.hash("Password123!", 4),
      role: "CAMPUS_ADMIN",
      schoolId: school.id,
      campusId: pp.id,
    },
  });
  const wrong = await submitLogin(html, { email: loginEmail, password: "wrong-password" });
  assert.equal(wrong.status, 303);
  assert.match(wrong.headers.get("location") ?? "", /error=invalid/);
  assert.ok(!wrong.headers.getSetCookie().some((c) => c.startsWith("edupro_session=")));

  const ok = await submitLogin(html, { email: loginEmail, password: "Password123!" });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get("location"), "/");
  const cookies = ok.headers.getSetCookie().map((c) => c.split(";")[0]);
  assert.ok(cookies.some((c) => c.startsWith("edupro_session=")));
  assert.ok(
    cookies.some((c) => c.startsWith("edupro_context=")),
    "a single campus is remembered at sign-in",
  );
  assert.equal((await get("/", cookies.join("; "))).status, 200);

  // A school chosen by link must still match the account.
  const mismatch = await submitLogin(html, { email: loginEmail, password: "Password123!", schoolId: otherSchool.id });
  assert.match(mismatch.headers.get("location") ?? "", /error=invalid/);
});

test("yearly programme offerings respect school, campus and organization scope", async () => {
  const makeProgramme = async (targetSchool) => {
    const curriculum = await prisma.curriculum.create({
      data: {
        schoolId: targetSchool.id,
        code: `YR-${run}`,
        name: "Yearly offering test",
      },
    });
    const programme = await prisma.programme.create({
      data: {
        curriculumId: curriculum.id,
        code: "Y",
        name: "Yearly programme",
        gradeFrom: 1,
        gradeTo: 6,
      },
    });
    const year = await prisma.academicYear.create({
      data: {
        schoolId: targetSchool.id,
        name: "Future offering year",
        startDate: new Date(Date.now() + 30 * 86_400_000),
        endDate: new Date(Date.now() + 365 * 86_400_000),
      },
    });
    return { programme, year };
  };
  const local = await makeProgramme(secondSchool);
  const foreign = await makeProgramme(otherSchool);
  const command = (campus, data) => ({
    action: "set-campus-programme",
    campusId: campus.id,
    programmeId: data.programme.id,
    academicYearId: data.year.id,
    active: false,
    gradeFrom: null,
    gradeTo: null,
  });
  const groupCookie = await cookie(groupAdmin, secondCampus);
  assert.equal((await post("/api/academic", groupCookie, command(secondCampus, local))).status, 200);
  assert.equal((await post("/api/academic", groupCookie, command(otherCampus, foreign))).status, 404);
  assert.equal((await post("/api/academic", await cookie(ppAdmin, pp), command(secondCampus, local))).status, 404);
  const catalog = await json(await get("/api/academic?view=catalog", groupCookie));
  assert.ok(catalog.data.offeringProgrammes.some((programme) => programme.id === local.programme.id));
  assert.ok(!catalog.data.offeringProgrammes.some((programme) => programme.id === foreign.programme.id));
});
