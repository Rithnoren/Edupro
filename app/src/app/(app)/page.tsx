import { redirect } from "next/navigation";
import { addDays, format, startOfWeek } from "date-fns";
import { campusWhere, getCtx, scoped } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import { AttendanceChart, FinanceChart, GenderChart } from "@/components/dashboard/Charts";
import MonthCalendar from "@/components/dashboard/MonthCalendar";
import { show } from "@/shared";
import { profileOf, profileString, themeOf } from "@/lib/school-settings";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function Home({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { denied } = await searchParams;
  const ctx = await getCtx();
  if (ctx.role === "STUDENT") redirect(ctx.profileId ? `/students/${ctx.profileId}` : "/api/logout?reason=permissions");
  if (ctx.role === "TEACHER") redirect(ctx.profileId ? `/teachers/${ctx.profileId}` : "/api/logout?reason=permissions");
  if (ctx.role === "PARENT") redirect("/students");
  if (ctx.role === "STAFF") return <div className="card">
    <h1 className="text-xl font-semibold">Welcome, {ctx.name}</h1>
    <p className="mt-2 text-sm">Use the menu to view campus announcements and events.</p>
    {denied && <p role="alert" className="mt-2 text-sm text-red-600">You do not have access to that page.</p>}
  </div>;

  const w = campusWhere(ctx);
  const monday = startOfWeek(new Date(), { weekStartsOn: 1 });
  const school = await prisma.school.findUnique({ where: { id: ctx.schoolId } });
  const modules = (school?.modules ?? {}) as Record<string, boolean>;
  const schoolLogo = school ? profileString(profileOf(school.settings), "schoolLogo") || school.logoUrl || "" : null;
  const purple = school && themeOf(school.settings) === "purple";
  const year = new Date().getUTCFullYear();

  const [students, teachers, parents, staff, sexes, attendance, events, announcements, tx] = await Promise.all([
    prisma.student.count({ where: { ...w, archivedAt: null } }),
    prisma.teacher.count({ where: w }),
    prisma.parent.count({ where: w }),
    prisma.user.count({ where: { ...w, role: "STAFF" } }),
    prisma.student.groupBy({ by: ["sex"], where: { ...w, archivedAt: null }, _count: true }),
    prisma.attendance.findMany({ where: { ...w, date: { gte: monday, lt: addDays(monday, 5) } } }),
    prisma.event.findMany({ where: scoped(ctx, "events"), include: { class: true }, orderBy: { startTime: "asc" }, take: 3 }),
    prisma.announcement.findMany({ where: scoped(ctx, "announcements"), orderBy: { date: "desc" }, take: 3 }),
    modules.finance === false
      ? Promise.resolve([])
      : prisma.transaction.findMany({ where: { ...w, date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } } }),
  ]);

  const count = (s: string) => sexes.find((x) => x.sex === s)?._count ?? 0;
  const boys = count("MALE"), girls = count("FEMALE"), other = count("OTHER");
  const pct = (n: number) => (students ? Math.round((n / students) * 100) : 0);

  const weekData = ["Mon", "Tue", "Wed", "Thu", "Fri"].map((name, i) => {
    const day = format(addDays(monday, i), "yyyy-MM-dd");
    const rows = attendance.filter((a) => a.date.toISOString().slice(0, 10) === day);
    return { name, present: rows.filter((r) => r.present).length, absent: rows.filter((r) => !r.present).length };
  });
  const financeData = MONTHS.map((name, m) => ({
    name,
    income: tx.filter((t) => t.type === "INCOME" && t.date.getUTCMonth() === m).reduce((a, t) => a + t.amount, 0),
    expense: tx.filter((t) => t.type === "EXPENSE" && t.date.getUTCMonth() === m).reduce((a, t) => a + t.amount, 0),
  }));

  const cards = [
    { label: "Students", value: students, bg: "bg-lamaPurple" },
    { label: "Teachers", value: teachers, bg: "bg-lamaYellow" },
    { label: "Parents", value: parents, bg: "bg-lamaPurple" },
    { label: "Staff", value: staff, bg: "bg-lamaYellow" },
  ];
  const notice = ["bg-lamaYellowLight", "bg-lamaPurpleLight", "bg-lamaSkyLight"];

  return (
    <div className="flex flex-col gap-4 xl:flex-row">
      <div className="flex-1 flex flex-col gap-4 min-w-0">
        {denied && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-600">You do not have access to that page.</p>}
        {purple && (
          <section className="dashboard-welcome rounded-2xl px-6 py-8 sm:px-8">
            <p className="text-xs font-bold uppercase tracking-widest">Your school workspace</p>
            <h1 className="mt-3 text-2xl font-bold sm:text-3xl">Welcome to {school.name}</h1>
            <p className="mt-2 text-sm">Bringing your school community and learning together.</p>
          </section>
        )}
        {schoolLogo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={schoolLogo} alt={`${school?.name} logo`} className="max-h-20 max-w-48 object-contain" />
        )}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {cards.map((c) => (
            <div key={c.label} className={`${purple ? "dashboard-stat" : c.bg} rounded-2xl p-4`}>
              <span className="text-[10px] bg-white rounded-full px-2 py-1 text-green-600">Total</span>
              <h2 className="text-2xl font-semibold my-3">{c.value}</h2>
              <p className="text-sm text-gray-600">{c.label}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card">
            <h2 className="font-semibold">Students</h2>
            <GenderChart boys={boys} girls={girls} />
            <div className="flex justify-center gap-8 text-center text-xs">
              <div><b className="block text-base">{boys}</b>Boys ({pct(boys)}%)</div>
              <div><b className="block text-base">{girls}</b>Girls ({pct(girls)}%)</div>
            </div>
            <p className="mt-2 text-center text-xs text-gray-500">Other or not disclosed: {other} ({pct(other)}%)</p>
          </div>
          <div className="card lg:col-span-2">
            <h2 className="font-semibold">Attendance</h2>
            {weekData.some((d) => d.present + d.absent) ? (
              <AttendanceChart data={weekData} />
            ) : (
              <p className="mt-2 text-sm text-gray-500">No attendance records for this week.</p>
            )}
          </div>
        </div>

        {financeData.some((d) => d.income || d.expense) && (
          <div className="card">
            <h2 className="font-semibold">Finance</h2>
            <p className="text-xs text-gray-500">{year} · {school?.currency} · Demonstration data</p>
            <FinanceChart data={financeData} />
          </div>
        )}
      </div>

      <div className="w-full xl:w-[380px] flex flex-col gap-4 shrink-0">
        <MonthCalendar eventDays={events.map((e) => e.startTime.toISOString().slice(0, 10))} />
        <div>
          <h2 className="font-semibold mb-2">Events</h2>
          <div className="flex flex-col gap-2">
            {events.map((e) => (
              <div key={e.id} className="rounded-md border-2 border-lamaSky p-3 bg-white">
                <div className="flex justify-between text-sm"><b>{e.title}</b><span className="text-[11px] text-gray-400">{show(e.startTime)}</span></div>
                <p className="text-xs text-gray-500">{e.class?.name ?? "All classes"}</p>
              </div>
            ))}
            {!events.length && <p className="text-sm text-gray-500">No events.</p>}
          </div>
        </div>
        <div>
          <h2 className="font-semibold mb-2">Announcements</h2>
          <div className="flex flex-col gap-2">
            {announcements.map((a, i) => (
              <div key={a.id} className={`${notice[i % 3]} rounded-md p-3`}>
                <div className="flex justify-between text-sm"><b>{a.title}</b><span className="text-[11px] text-gray-400">{format(a.date, "MMM d, yyyy")}</span></div>
                <p className="text-xs text-gray-500 mt-1">{a.description}</p>
              </div>
            ))}
            {!announcements.length && <p className="text-sm text-gray-500">No announcements.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
