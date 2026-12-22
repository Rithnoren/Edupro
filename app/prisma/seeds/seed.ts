/* eslint-disable @typescript-eslint/no-explicit-any */
import { PrismaClient, type Day, type Sex } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const PASSWORD = "Password123!";

import { CURRICULA } from "./curricula";
import { makeGradeSnapshot } from "../../src/lib/academic/grade-snapshot";

const SUBJECTS = [
  "Mathematics",
  "Khmer Language",
  "English",
  "Science",
  "Social Studies",
  "Art",
  "Physical Education",
  "ICT",
  "History",
  "Music",
];
const DAYS: Day[] = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"];
const SEX: Sex[] = ["MALE", "FEMALE", "OTHER"];
const d = (s: string) => new Date(s);

async function main() {
  if (await prisma.school.count()) {
    console.log("Database already seeded. Run `npx prisma migrate reset` to start over.");
    return;
  }
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  const school = await prisma.school.create({
    data: {
      name: "Schoolama International School",
      modules: { finance: true, attendance: true, messages: false },
      settings: { terms: 3, workingDays: DAYS, periodMinutes: 60, dayStart: "08:00", dayEnd: "16:00" },
    },
  });
  await prisma.academicYear.create({
    data: {
      schoolId: school.id,
      name: "2026-2027",
      startDate: d("2026-08-24"),
      endDate: d("2027-06-18"),
      current: true,
    },
  });

  const programmes: Record<string, string> = {};
  for (const c of CURRICULA) {
    const cur = await prisma.curriculum.create({ data: { schoolId: school.id, code: c.code, name: c.name } });
    for (const p of c.programmes) {
      const prog = await prisma.programme.create({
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
      programmes[`${c.code}.${p.code}`] = prog.id;
    }
  }

  const user = (email: string, name: string, role: any, campusId: string | null) =>
    prisma.user.create({ data: { email, name, role, passwordHash, schoolId: school.id, campusId } });

  await user("admin1@sample.school", "Super Admin", "SUPER_ADMIN", null);

  const campusDefs = [
    {
      code: "PP",
      name: "Phnom Penh Main Campus",
      address: "1 Norodom Boulevard, Phnom Penh",
      phone: "+855 23 000 001",
      teachers: 10,
      grades: 10,
      adminEmail: "pp.admin@sample.school",
      cambridgeFrom: 7,
    },
    {
      code: "SR",
      name: "Siem Reap Campus",
      address: "20 Sivutha Street, Siem Reap",
      phone: "+855 63 000 002",
      teachers: 3,
      grades: 3,
      adminEmail: "sr.admin@sample.school",
      cambridgeFrom: 1,
    },
  ];

  let tN = 0,
    sN = 0,
    pN = 0;
  for (const def of campusDefs) {
    const campus = await prisma.campus.create({
      data: { schoolId: school.id, code: def.code, name: def.name, address: def.address, phone: def.phone },
    });
    await user(def.adminEmail, `${def.code} Campus Admin`, "CAMPUS_ADMIN", campus.id);
    await user(`staff.${def.code.toLowerCase()}@sample.school`, `${def.code} Staff`, "STAFF", campus.id);

    const grades = [];
    for (let l = 1; l <= 12; l++)
      grades.push(await prisma.grade.create({ data: { campusId: campus.id, level: l, name: `Grade ${l}` } }));

    const subjects = [];
    for (const name of SUBJECTS.slice(0, def.teachers))
      subjects.push(await prisma.subject.create({ data: { campusId: campus.id, name } }));

    const teachers = [];
    for (let i = 0; i < def.teachers; i++) {
      tN++;
      const u = await user(`teacher${tN}@sample.school`, `Teacher ${tN}`, "TEACHER", campus.id);
      teachers.push(
        await prisma.teacher.create({
          data: {
            userId: u.id,
            campusId: campus.id,
            code: `TCH-${String(tN).padStart(3, "0")}`,
            sex: SEX[tN % 3],
            phone: `+855 12 34 56 ${String(tN).padStart(2, "0")}`,
            address: `${tN} University Avenue, ${def.code === "PP" ? "Phnom Penh" : "Siem Reap"}`,
            subjects: { connect: { id: subjects[i].id } },
          },
        }),
      );
    }

    const classes = [];
    for (let g = 1; g <= def.grades; g++) {
      const useCambridge = g >= def.cambridgeFrom;
      const programmeId = useCambridge
        ? programmes[`CAMBRIDGE.${g <= 6 ? "PRIMARY" : g <= 9 ? "LOWER_SEC" : "IGCSE"}`]
        : programmes[`IB.${g <= 5 ? "PYP" : g <= 10 ? "MYP" : "DP"}`];
      classes.push(
        await prisma.class.create({
          data: {
            campusId: campus.id,
            name: `Grade ${g} A`,
            gradeId: grades[g - 1].id,
            programmeId,
            supervisorId: teachers[(g - 1) % teachers.length].id,
          },
        }),
      );
    }

    const parents = [];
    for (let i = 0; i < def.grades; i++) {
      pN++;
      const u = await user(`parent${pN}@sample.school`, `Parent ${pN}`, "PARENT", campus.id);
      parents.push(
        await prisma.parent.create({
          data: {
            userId: u.id,
            campusId: campus.id,
            phone: `+855 11 22 33 ${String(pN).padStart(2, "0")}`,
            address: `${pN} Riverside, ${def.code === "PP" ? "Phnom Penh" : "Siem Reap"}`,
          },
        }),
      );
    }

    const students = [];
    for (let i = 0; i < def.grades; i++) {
      sN++;
      const u = await user(`student${sN}@sample.school`, `Student ${sN}`, "STUDENT", campus.id);
      students.push(
        await prisma.student.create({
          data: {
            userId: u.id,
            campusId: campus.id,
            code: `STU-${String(sN).padStart(3, "0")}`,
            sex: SEX[sN % 3],
            birthday: d(`${2026 - 6 - (i + 1)}-03-15`),
            phone: `+855 10 23 45 ${String(sN).padStart(2, "0")}`,
            address: `${sN} Norodom Boulevard, ${def.code === "PP" ? "Phnom Penh" : "Siem Reap"}`,
            gradeId: grades[i].id,
            classId: classes[i].id,
            parentId: parents[i].id,
          },
        }),
      );
    }

    // One lesson per class, taught by the matching teacher
    for (let i = 0; i < def.grades; i++) {
      const teacher = teachers[i % teachers.length];
      const subject = subjects[i % subjects.length];
      const hour = 9 + (i % 4);
      const lesson = await prisma.lesson.create({
        data: {
          campusId: campus.id,
          name: `${subject.name} - ${classes[i].name}`,
          day: DAYS[i % 5],
          startTime: `${String(hour).padStart(2, "0")}:00`,
          endTime: `${String(hour + 1).padStart(2, "0")}:00`,
          subjectId: subject.id,
          classId: classes[i].id,
          teacherId: teacher.id,
        },
      });
      const exam = await prisma.exam.create({
        data: {
          campusId: campus.id,
          title: `${subject.name} Mid-term`,
          lessonId: lesson.id,
          startTime: d("2026-10-12T09:00:00Z"),
          endTime: d("2026-10-12T10:30:00Z"),
          maxScore: 100,
        },
      });
      const asg = await prisma.assignment.create({
        data: {
          campusId: campus.id,
          title: `${subject.name} Homework 1`,
          lessonId: lesson.id,
          startDate: d("2026-09-01"),
          dueDate: d("2026-09-15"),
          maxScore: 20,
        },
      });
      const programmeId = classes[i].programmeId;
      const programme = programmeId
        ? await prisma.programme.findUniqueOrThrow({ where: { id: programmeId }, include: { boundaries: true } })
        : null;
      const examScore = 70 + ((i * 7) % 25),
        assignmentScore = 12 + (i % 8);
      await prisma.result.create({
        data: {
          campusId: campus.id,
          studentId: students[i].id,
          examId: exam.id,
          score: examScore,
          gradeSnapshot: makeGradeSnapshot(examScore, exam.maxScore, programme),
        },
      });
      await prisma.result.create({
        data: {
          campusId: campus.id,
          studentId: students[i].id,
          assignmentId: asg.id,
          score: assignmentScore,
          gradeSnapshot: makeGradeSnapshot(assignmentScore, asg.maxScore, programme),
        },
      });

      for (let day = 0; day < 7; day++) {
        await prisma.attendance.create({
          data: {
            campusId: campus.id,
            studentId: students[i].id,
            date: new Date(Date.UTC(2026, 11, 9 + day)),
            present: (i + day) % 6 !== 0,
            lessonId: lesson.id,
          },
        });
      }
    }

    for (let e = 1; e <= 3; e++) {
      await prisma.event.create({
        data: {
          campusId: campus.id,
          title: `School Event ${e}`,
          description: `Whole-class activity ${e}.`,
          startTime: d(`2026-02-0${e}T09:00:00Z`),
          endTime: d(`2026-02-0${e}T10:00:00Z`),
          classId: classes[e - 1]?.id,
        },
      });
    }
    const notices = [
      [
        "Winter break schedule",
        "Please review the winter break schedule and contact the school office with any questions.",
        "2026-12-09",
      ],
      [
        "Parent-teacher meetings",
        "Families can contact the school office to arrange a meeting with their student's teacher.",
        "2026-12-08",
      ],
      [
        "School activities",
        "Check the school notice board for schedules and details about upcoming activities.",
        "2026-12-07",
      ],
    ];
    for (const [title, description, date] of notices)
      await prisma.announcement.create({ data: { campusId: campus.id, title, description, date: d(date) } });

    for (let m = 0; m < 12; m++) {
      const base = def.code === "PP" ? 1 : 0.5;
      await prisma.transaction.create({
        data: {
          campusId: campus.id,
          type: "INCOME",
          category: "Tuition",
          amount: Math.round(base * (1500 + ((m * 397) % 2000))),
          date: new Date(Date.UTC(2026, m, 15)),
        },
      });
      await prisma.transaction.create({
        data: {
          campusId: campus.id,
          type: "EXPENSE",
          category: "Operations",
          amount: Math.round(base * (1000 + ((m * 251) % 1500))),
          date: new Date(Date.UTC(2026, m, 20)),
        },
      });
    }
  }
  console.log(`Seeded. Sign in with admin1@sample.school / ${PASSWORD}`);
}

main().finally(() => prisma.$disconnect());
