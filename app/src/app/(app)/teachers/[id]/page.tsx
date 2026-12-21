import Link from "next/link";
import { notFound } from "next/navigation";
import { campusWhere, getCtx, scoped } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import ScheduleCalendar from "@/components/dashboard/ScheduleCalendar";
import { Building2, CalendarCheck, Library, Mail, NotebookText, Phone, School } from "lucide-react";

export default async function TeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getCtx();
  const teacher = await prisma.teacher.findFirst({
    where: scoped(ctx, "teachers", { id }),
    include: { user: true, campus: true, subjects: { where: campusWhere(ctx) }, lessons: { where: scoped(ctx, "lessons"), include: { class: true, attendances: { where: scoped(ctx, "attendance") } } } },
  });
  if (!teacher) notFound();

  const classNames = [...new Set(teacher.lessons.map((l) => l.class.name))];
  const records = teacher.lessons.flatMap((l) => l.attendances);
  const rate = records.length ? Math.round((records.filter((r) => r.present).length / records.length) * 100) : null;
  const shortcuts = [
    ["Classes", "/classes", "bg-lamaSkyLight text-sky-700"],
    ["Students", "/students", "bg-lamaPurpleLight text-purple-700"],
    ["Lessons", "/lessons", "bg-lamaYellowLight text-yellow-700"],
    ["Exams", "/exams", "bg-pink-50 text-pink-700"],
    ["Assignments", "/assignments", "bg-sky-50 text-cyan-700"],
  ];

  return (
    <div className="flex flex-col gap-4 xl:flex-row">
      <div className="flex-1 min-w-0 flex flex-col gap-4">
        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="bg-lamaSky rounded-xl p-5 flex gap-5 lg:w-2/3">
            <div className="size-24 shrink-0 rounded-full bg-white/70 flex items-center justify-center text-xl font-semibold">
              {teacher.user.name.split(" ").map((p) => p[0]).join("").slice(0, 2)}
            </div>
            <div className="flex flex-col gap-2 text-sm">
              <h1 className="text-xl font-semibold">{teacher.user.name}</h1>
              <p className="text-gray-600">
                Teaching {teacher.subjects.map((s) => s.name).join(", ") || "no subjects yet"} across {classNames.length} {classNames.length === 1 ? "class" : "classes"}.
              </p>
              <p className="flex items-center gap-1 text-xs"><Building2 className="size-3" /> {teacher.campus.name} · {teacher.code}</p>
              <div className="flex flex-wrap gap-4 text-xs">
                <span className="flex items-center gap-1"><Mail className="size-3" />{teacher.user.email}</span>
                {teacher.phone && <span className="flex items-center gap-1"><Phone className="size-3" />{teacher.phone}</span>}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:w-1/3">
            <Stat icon={<CalendarCheck className="size-5" />} value={rate != null ? `${rate}%` : "—"} label="Attendance" />
            <Stat icon={<Library className="size-5" />} value={teacher.subjects.length} label="Subjects" />
            <Stat icon={<NotebookText className="size-5" />} value={teacher.lessons.length} label="Lessons" />
            <Stat icon={<School className="size-5" />} value={classNames.length} label="Classes" />
          </div>
        </div>
        <div className="card">
          <div className="flex justify-between">
            <h2 className="text-lg font-semibold">Teacher&apos;s Schedule</h2>
            <Link href="/lessons" className="text-xs text-gray-500">View lessons</Link>
          </div>
          <ScheduleCalendar lessons={teacher.lessons.map((l) => ({ id: l.id, title: `${l.name}`, day: l.day, start: l.startTime, end: l.endTime }))} />
        </div>
      </div>
      <div className="w-full xl:w-[380px] shrink-0">
        <div className="card">
          <h2 className="text-lg font-semibold mb-3">Shortcuts</h2>
          <div className="flex flex-wrap gap-2 text-xs">
            {shortcuts.map(([label, href, cls]) => (
              <Link key={label} href={href} className={`rounded-md px-3 py-2 ${cls}`}>Teacher&apos;s {label}</Link>
            ))}
          </div>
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
