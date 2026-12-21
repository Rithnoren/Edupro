import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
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
  const bad = (data) =>
    assert.rejects(prisma.roleAssignment.create({ data: { role: "TEACHER", userId: ppAdmin.id, ...data } }));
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
    userId: ppAdmin.id,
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

test("a single-context user skips the selector and the cookie is kept in step", async () => {
  const bare = await cookie(ppAdmin);
  const first = await get("/", bare);
  assert.match(first.headers.get("location") ?? "", /contexts\/refresh/);
  const refresh = await get("/api/v1/me/contexts/refresh", bare);
  assert.equal(refresh.status, 303);
  const header = refresh.headers.getSetCookie().find((c) => c.startsWith("edupro_context="));
  assert.ok(header);
  assert.equal((await get("/", `${bare}; ${header.split(";")[0]}`)).status, 200);
  assert.doesNotMatch(await (await get("/", `${bare}; ${header.split(";")[0]}`)).text(), /Switch campus/);
  assert.match((await get("/select-context", bare)).headers.get("location") ?? "", /contexts\/refresh/);
  // A cookie claiming a higher role than the database grants is corrected, not trusted.
  const stale = `${bare}; edupro_context=${await context(ppAdmin, pp, "SUPER_ADMIN")}`;
  assert.match((await get("/", stale)).headers.get("location") ?? "", /contexts\/refresh/);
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
    const redirected = await get("/", stale);
    assert.match(redirected.headers.get("location") ?? "", /contexts\/refresh/);
    const refresh = await get("/api/v1/me/contexts/refresh", stale);
    const header = refresh.headers.getSetCookie().find((c) => c.startsWith("edupro_context="));
    assert.equal(
      (await get("/", `${cookies}; ${header.split(";")[0]}`)).status,
      200,
      "the only remaining campus is entered after the refresh",
    );
    const me = await json(await get("/api/v1/me", `${cookies}; ${header.split(";")[0]}`));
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
