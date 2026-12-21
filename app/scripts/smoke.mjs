// Smoke test: signs sessions for several roles and checks status codes / redirects.
// Usage: node scripts/smoke.mjs  (server must be running on BASE, default http://localhost:3100)
import { SignJWT } from "jose";
import { PrismaClient } from "@prisma/client";
import fs from "node:fs";

const env = Object.fromEntries(fs.readFileSync(".env", "utf8").split(/\r?\n/).filter(Boolean).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const BASE = process.env.BASE ?? "http://localhost:3100";
const prisma = new PrismaClient();
const secret = new TextEncoder().encode(env.AUTH_SECRET);

async function cookieFor(email) {
  const u = await prisma.user.findUnique({ where: { email }, include: { teacher: true, student: true, parent: true } });
  const t = await new SignJWT({ uid: u.id, name: u.name, email, role: u.role, schoolId: u.schoolId, campusId: u.campusId, profileId: u.teacher?.id ?? u.student?.id ?? u.parent?.id ?? null })
    .setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(secret);
  return `edupro_session=${t}`;
}
async function get(path, cookie) {
  const r = await fetch(BASE + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
  return `${r.status}${r.headers.get("location") ? " -> " + r.headers.get("location") : ""}`;
}

const students = await prisma.student.findMany({ include: { user: true }, orderBy: { code: "asc" } });
const s2 = students.find((s) => s.user.email === "student2@sample.school");
const t1 = await prisma.teacher.findFirst({ where: { user: { email: "teacher1@sample.school" } } });
const t2 = await prisma.teacher.findFirst({ where: { user: { email: "teacher2@sample.school" } } });

const cases = [
  ["anon", null, "/"], ["anon", null, "/students"],
  ["super", "admin1@sample.school", "/"], ["super", "admin1@sample.school", "/teachers"],
  ["super", "admin1@sample.school", "/results"], ["super", "admin1@sample.school", "/lessons"],
  ["super", "admin1@sample.school", "/admin/campus-settings"], ["super", "admin1@sample.school", "/admin/settings"],
  ["super", "admin1@sample.school", "/admin/curricula"], ["super", "admin1@sample.school", "/admin/finance"],
  ["super", "admin1@sample.school", `/students/${s2.id}`], ["super", "admin1@sample.school", `/teachers/${t1.id}`],
  ["campusadmin", "pp.admin@sample.school", "/admin/campus-settings"],
  ["campusadmin", "pp.admin@sample.school", "/admin/settings"], // school administrators only
  ["student1", "student1@sample.school", `/students/${s2.id}`], // other student => 404
  ["student1", "student1@sample.school", "/teachers/new"],
  ["student1", "student1@sample.school", "/admin/finance"],
  ["teacher1", "teacher1@sample.school", `/teachers/${t2.id}`],
  ["teacher1", "teacher1@sample.school", "/students"], ["teacher1", "teacher1@sample.school", "/students/new"],
  ["teacher1", "teacher1@sample.school", "/exams/new"],
  ["parent1", "parent1@sample.school", "/students"], ["parent1", "parent1@sample.school", `/students/${s2.id}`],
];
for (const [label, email, path] of cases) console.log(label.padEnd(12), path.padEnd(48), await get(path, email ? await cookieFor(email) : null));
await prisma.$disconnect();
