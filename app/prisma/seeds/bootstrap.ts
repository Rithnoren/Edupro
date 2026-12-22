// First-run setup for production: creates the school, one campus, grades, curricula and a super admin.
// Safe to run repeatedly; does nothing once a school exists. No demo data.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { CURRICULA } from "./curricula";

const prisma = new PrismaClient();

async function main() {
  if (await prisma.school.count()) {
    console.log("Already initialised, skipping bootstrap.");
    return;
  }
  const email = process.env.ADMIN_EMAIL?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password || password.length < 12)
    throw new Error("ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters are required.");

  const school = await prisma.school.create({
    data: {
      name: process.env.SCHOOL_NAME || "My School",
      modules: { finance: true, attendance: true, messages: false },
      settings: { terms: 3, periodMinutes: 60, dayStart: "08:00", dayEnd: "16:00" },
    },
  });
  const campus = await prisma.campus.create({
    data: { schoolId: school.id, code: "MAIN", name: process.env.CAMPUS_NAME || "Main Campus" },
  });
  await prisma.grade.createMany({
    data: Array.from({ length: 12 }, (_, i) => ({ campusId: campus.id, level: i + 1, name: `Grade ${i + 1}` })),
  });
  for (const c of CURRICULA) {
    const cur = await prisma.curriculum.create({ data: { schoolId: school.id, code: c.code, name: c.name } });
    for (const p of c.programmes) {
      await prisma.programme.create({
        data: {
          curriculumId: cur.id,
          code: p.code,
          name: p.name,
          gradeFrom: p.gradeFrom,
          gradeTo: p.gradeTo,
          levelTerm: c.levelTerm,
          boundaries: { create: p.boundaries },
        },
      });
    }
  }
  await prisma.user.create({
    data: {
      email,
      name: "Administrator",
      role: "SUPER_ADMIN",
      passwordHash: await bcrypt.hash(password, 12),
      schoolId: school.id,
    },
  });
  console.log(`Bootstrap complete. Sign in as ${email}`);
}

main().finally(() => prisma.$disconnect());
