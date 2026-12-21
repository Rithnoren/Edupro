import Link from "next/link";
import { notFound } from "next/navigation";
import { getCtx, scoped } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import { canRead } from "@/lib/auth/permissions";
import { gradeFor } from "@/lib/utils";
import ScheduleCalendar from "@/components/dashboard/ScheduleCalendar";
import { PerformanceGauge } from "@/components/dashboard/Charts";
import { Building2, Mail, Phone, TrendingUp, BookOpen, GraduationCap } from "lucide-react";

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getCtx();
  if (!canRead(ctx.role, "students")) notFound();
  const student = await prisma.student.findFirst({
    where: scoped(ctx, "students", { id }),
    include: {
      user: true, grade: true, campus: true,
      class: { include: { programme: { include: { boundaries: true, curriculum: true } }, lessons: { where: scoped(ctx, "lessons") } } },
      results: { where: scoped(ctx, "results"), include: { exam: true, assignment: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!student) notFound();
  const transfers = ["SUPER_ADMIN", "STUDENT", "PARENT"].includes(ctx.role)
    ? await prisma.studentTransfer.findMany({ where: { studentId: student.id }, include: { fromCampus: true, toCampus: true }, orderBy: { transferredAt: "desc" } })
    : [];

  const pctOf = (r: (typeof student.results)[number]) => (r.score / ((r.exam ?? r.assignment)?.maxScore ?? 100)) * 100;
  const latest = student.results[0];
  const latestPct = latest ? pctOf(latest) : null;
  const avg = student.results.length ? student.results.reduce((a, r) => a + pctOf(r), 0) / student.results.length : null;
  const programme = student.class.programme;
  const boundaries = programme?.boundaries ?? [];
  const spansCampuses = student.results.some((result) => result.campusId !== student.campusId);
  const avgGrade = avg != null && boundaries.length && !spansCampuses ? gradeFor(avg, boundaries) : null;
  const q = encodeURIComponent(student.class.name);
  const shortcuts = [
    ["Classes", `/classes?q=${q}`, "bg-lamaSkyLight text-sky-700"],
    ["Teachers", `/teachers`, "bg-lamaPurpleLight text-purple-700"],
    ["Lessons", `/lessons?q=${q}`, "bg-lamaYellowLight text-yellow-700"],
    ["Exams", `/exams?q=${q}`, "bg-pink-50 text-pink-700"],
    ["Assignments", `/assignments?q=${q}`, "bg-sky-50 text-cyan-700"],
  ];

  return (
    <div className="flex flex-col gap-4 xl:flex-row">
      <div className="flex-1 min-w-0 flex flex-col gap-4">
        {student.archivedAt && <p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-900">Archived student. Historical records remain available; the student cannot sign in.</p>}
        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="bg-lamaSky rounded-xl p-5 flex gap-5 lg:w-2/3">
            <div className="size-24 shrink-0 rounded-full bg-white/70 flex items-center justify-center text-xl font-semibold">
              {student.user.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
            </div>
            <div className="flex flex-col gap-2 text-sm">
              <h1 className="text-xl font-semibold">{student.user.name}</h1>
              <p className="text-gray-600">{student.archivedAt ? "Last recorded: " : ""}{student.grade.name} student in class {student.class.name}.</p>
              <p>Student ID: <b>{student.code}</b></p>
              <p className="flex items-center gap-1 text-xs"><Building2 className="size-3" /> {student.campus.name}
                {student.class.programme && <> · {student.class.programme.curriculum.code} {student.class.programme.code}</>}
              </p>
              <div className="flex flex-wrap gap-4 text-xs">
                <span className="flex items-center gap-1"><Mail className="size-3" />{student.user.email}</span>
                {student.phone && <span className="flex items-center gap-1"><Phone className="size-3" />{student.phone}</span>}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:w-1/3">
            <Stat icon={<TrendingUp className="size-5" />} value={latestPct != null ? `${Math.round(latestPct)}` : "—"} label="Latest Score" />
            <Stat icon={<BookOpen className="size-5" />} value={student.class.lessons.length} label="Lessons" />
            <Stat icon={<GraduationCap className="size-5" />} value={student.grade.name} label="Grade" />
            <Stat icon={<Building2 className="size-5" />} value={student.class.name} label="Class" />
          </div>
        </div>
        <div className="card">
          {transfers.length > 0 && <div className="mb-4">
            <h2 className="text-lg font-semibold">Campus transfer history</h2>
            {transfers.map((transfer) => <p key={transfer.id} className="mt-1 text-sm">
              {transfer.fromCampus.name} ({transfer.fromGrade}, {transfer.fromClass}) → {transfer.toCampus.name} ({transfer.toGrade}, {transfer.toClass}) · {transfer.transferredAt.toISOString().slice(0, 10)}
            </p>)}
          </div>}
          {!student.archivedAt && <><div className="flex justify-between">
            <h2 className="text-lg font-semibold">Student&apos;s Schedule</h2>
            <Link href={`/lessons?q=${q}`} className="text-xs text-gray-500">View lessons</Link>
          </div>
          <ScheduleCalendar lessons={student.class.lessons.map((l) => ({ id: l.id, title: l.name, day: l.day, start: l.startTime, end: l.endTime }))} /></>}
        </div>
      </div>
      <div className="w-full xl:w-[380px] shrink-0 flex flex-col gap-4">
        <div className="card">
          <h2 className="text-lg font-semibold mb-3">Shortcuts</h2>
          <div className="flex flex-wrap gap-2 text-xs">
            {shortcuts.map(([label, href, cls]) => (
              <Link key={label} href={href} className={`rounded-md px-3 py-2 ${cls}`}>Student&apos;s {label}</Link>
            ))}
          </div>
        </div>
        <div className="card">
          <h2 className="text-lg font-semibold">Performance</h2>
          {avg != null && avgGrade ? (
            <>
              <PerformanceGauge value={avg} label={avgGrade.grade} />
              <p className="text-center text-xs text-gray-500 mt-2">
                {student.class.programme?.curriculum.name} · {student.class.programme?.name}
                {avgGrade.descriptor ? ` · ${avgGrade.descriptor}` : ""}
              </p>
            </>
          ) : (
            <p className="mt-4 text-center text-sm text-gray-500">
              {avg == null ? "No results yet." : spansCampuses ? "Aggregate performance across campuses is not available." : "Performance scale is not configured."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: React.ReactNode; label: string }) {
  return (
    <div className="card flex items-center gap-3">
      <span className="text-gray-500">{icon}</span>
      <div><h3 className="text-lg font-semibold leading-tight">{value}</h3><span className="text-xs text-gray-400">{label}</span></div>
    </div>
  );
}
