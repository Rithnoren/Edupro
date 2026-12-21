import { test } from "node:test";
import assert from "node:assert/strict";
import { buildContexts, legacyAssignments, pickContext, availableContexts } from "../src/lib/tenancy/contexts.ts";
import { signContextCookie, verifyContextCookie } from "../src/lib/tenancy/context-cookie.ts";
import { SETTINGS, resolveSetting, resolveAllSettings, settingDefinition } from "../src/lib/settings/registry.ts";

process.env.AUTH_SECRET ||= "unit-test-secret-unit-test-secret";

const campus = (id, schoolId, organizationId, extra = {}) => ({
  id,
  name: `Campus ${id}`,
  active: true,
  schoolId,
  schoolName: `School ${schoolId}`,
  organizationId,
  organizationName: `Org ${organizationId}`,
  organizationActive: true,
  ...extra,
});
const campuses = [
  campus("c1", "s1", "o1"),
  campus("c2", "s1", "o1"),
  campus("c3", "s2", "o1"),
  campus("c4", "s3", "o2"),
];
const assignment = (role, scope, organizationId, schoolId = null, campusId = null) => ({
  role,
  scope,
  organizationId,
  schoolId,
  campusId,
});

test("organization scope reaches every school of the organization but never another organization", () => {
  const contexts = buildContexts([assignment("SUPER_ADMIN", "ORGANIZATION", "o1")], campuses);
  assert.deepEqual(
    contexts.map((c) => c.campusId),
    ["c1", "c2", "c3"],
  );
});

test("school scope reaches only that school and campus scope only that campus", () => {
  assert.deepEqual(
    buildContexts([assignment("SUPER_ADMIN", "SCHOOL", "o1", "s1")], campuses).map((c) => c.campusId),
    ["c1", "c2"],
  );
  assert.deepEqual(
    buildContexts([assignment("TEACHER", "CAMPUS", "o1", "s1", "c2")], campuses).map((c) => c.campusId),
    ["c2"],
  );
});

test("a mismatched organization or school never grants access", () => {
  assert.deepEqual(buildContexts([assignment("SUPER_ADMIN", "SCHOOL", "o2", "s1")], campuses), []);
  assert.deepEqual(buildContexts([assignment("TEACHER", "CAMPUS", "o1", "s2", "c1")], campuses), []);
});

test("the highest role covering a campus wins and roles can differ per campus", () => {
  const contexts = buildContexts(
    [
      assignment("TEACHER", "SCHOOL", "o1", "s1"),
      assignment("CAMPUS_ADMIN", "CAMPUS", "o1", "s1", "c2"),
      assignment("PARENT", "CAMPUS", "o1", "s1", "c2"),
    ],
    campuses,
  );
  assert.deepEqual(
    contexts.map((c) => [c.campusId, c.role]),
    [
      ["c1", "TEACHER"],
      ["c2", "CAMPUS_ADMIN"],
    ],
  );
});

test("inactive campuses or organizations are listed but unavailable", () => {
  const contexts = buildContexts(
    [assignment("SUPER_ADMIN", "ORGANIZATION", "o1")],
    [
      campus("c1", "s1", "o1"),
      campus("c2", "s1", "o1", { active: false }),
      campus("c3", "s2", "o1", { organizationActive: false }),
    ],
  );
  assert.deepEqual(
    contexts.map((c) => c.available),
    [true, false, false],
  );
  assert.deepEqual(
    availableContexts(contexts).map((c) => c.campusId),
    ["c1"],
  );
});

test("legacy users map to school-wide or campus scope", () => {
  const base = { schoolId: "s1", organizationId: "o1", extraCampusIds: ["c2", "c1"] };
  assert.deepEqual(
    legacyAssignments({ ...base, role: "SUPER_ADMIN", campusId: null }).map((a) => a.scope),
    ["SCHOOL"],
  );
  assert.deepEqual(
    legacyAssignments({ ...base, role: "CAMPUS_ADMIN", campusId: "c1" })
      .map((a) => a.campusId)
      .sort(),
    ["c1", "c2"],
  );
  assert.deepEqual(legacyAssignments({ ...base, role: "TEACHER", campusId: null, extraCampusIds: [] }), []);
});

test("pickContext selects the requested campus or the only context, never a guess", () => {
  const all = buildContexts([assignment("SUPER_ADMIN", "SCHOOL", "o1", "s1")], campuses);
  assert.equal(pickContext(all, "c2")?.campusId, "c2");
  assert.equal(pickContext(all, "c9"), undefined);
  assert.equal(pickContext(all, undefined), undefined);
  assert.equal(pickContext([all[0]], undefined)?.campusId, "c1");
});

test("context cookie belongs to one user and rejects tampering", async () => {
  const token = await signContextCookie({ uid: "u1", campusId: "c1", schoolId: "s1", role: "TEACHER" });
  assert.equal((await verifyContextCookie(token, "u1"))?.role, "TEACHER");
  assert.equal(await verifyContextCookie(token, "u2"), null);
  assert.equal(await verifyContextCookie(`${token}x`, "u1"), null);
  assert.equal(await verifyContextCookie(undefined, "u1"), null);
});

const school = {
  primaryColor: "#112233",
  accentColor: "#445566",
  timezone: "Asia/Bangkok",
  currency: "USD",
  modules: { finance: true },
  settings: { dayStart: "07:30", schoolProfile: { schoolLogo: "data:logo" } },
};

test("settings resolve campus override, then school default, then system default", () => {
  const dayStart = settingDefinition("calendar.dayStart");
  const dayEnd = settingDefinition("calendar.dayEnd");
  const campusSettings = { overrides: { "calendar.dayStart": "09:00" }, city: "Siem Reap" };
  assert.deepEqual(resolveSetting(dayStart, school, campusSettings), {
    key: "calendar.dayStart",
    label: "Day start",
    value: "09:00",
    source: "campus",
    overridable: true,
  });
  assert.equal(resolveSetting(dayStart, school, {}).value, "07:30");
  assert.equal(resolveSetting(dayStart, school, {}).source, "school");
  assert.deepEqual(
    [resolveSetting(dayEnd, school, {}).value, resolveSetting(dayEnd, school, {}).source],
    ["16:00", "default"],
  );
});

test("branding and entitlements are never overridable and stored overrides for them are ignored", () => {
  const locked = SETTINGS.filter((def) => /^(branding|entitlements)\./.test(def.key));
  assert.ok(locked.length >= 8);
  assert.ok(locked.every((def) => !def.overridableAtCampus));
  const tampered = { overrides: { "branding.primaryColor": "#000000", "entitlements.finance": false } };
  const resolved = Object.fromEntries(resolveAllSettings(school, tampered).map((s) => [s.key, s]));
  assert.deepEqual(
    [resolved["branding.primaryColor"].value, resolved["branding.primaryColor"].source],
    ["#112233", "school"],
  );
  assert.equal(resolved["entitlements.finance"].value, true);
  assert.equal(resolved["branding.schoolLogo"].value, "data:logo");
});

test("overridable settings validate their values", () => {
  const ok = (key, value) => settingDefinition(key).schema.safeParse(value).success;
  assert.ok(ok("locale.currency", "KHR") && !ok("locale.currency", "euro"));
  assert.ok(ok("locale.timezone", "Asia/Phnom_Penh") && !ok("locale.timezone", "Mars/Base"));
  assert.ok(ok("calendar.dayStart", "07:05") && !ok("calendar.dayStart", "25:00"));
  assert.ok(
    ok("calendar.workingDays", ["MONDAY"]) &&
      !ok("calendar.workingDays", []) &&
      !ok("calendar.workingDays", ["FUNDAY"]),
  );
  assert.ok(
    ok("calendar.periodMinutes", 45) && !ok("calendar.periodMinutes", 1.5) && !ok("calendar.periodMinutes", 500),
  );
});
