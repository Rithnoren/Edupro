import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { canManageCalendar, resolveCurrentYear } from "@/lib/academic/calendar";
import { getCtx } from "@/lib/auth/context";
import { clearProgrammeYear, createAcademicTerm, createAcademicYear, setCurrentAcademicYear, startAcademicYear, updateAcademicTerm, updateAcademicYear } from "./actions";

const field = "flex flex-col gap-1 text-sm";
const formatInput = (date: Date) => date.toISOString().slice(0, 10);
const formatDate = (date: Date) => new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }).format(date);
const colours = ["bg-emerald-600", "bg-blue-600", "bg-orange-600", "bg-violet-600", "bg-rose-600", "bg-cyan-700"];
type Year = Prisma.AcademicYearGetPayload<{ include: { programme: true; terms: true } }>;

const url = (programme: string | null) => `/admin/academic-calendar${programme ? `?programme=${programme}` : ""}`;

function ViewFields({ programme }: { programme: string | null }) {
  return <input type="hidden" name="view_programme" value={programme ?? ""} />;
}

function CorrectionFields({ canCorrect }: { canCorrect: boolean }) {
  if (!canCorrect) return <p className="text-sm text-amber-900 md:col-span-4">Only a school administrator can correct dates or add terms after the year starts.</p>;
  return <div className="space-y-2 rounded bg-amber-50 p-3 text-sm text-amber-900 md:col-span-4">
    <p>Changes to dates or adding a term require an audited correction after the year starts. Name corrections do not.</p>
    <label className="flex items-center gap-2"><input type="checkbox" name="correction" /> Confirm calendar correction</label>
    <label className={field}>Reason for correction (10–500 characters)<input name="correctionReason" maxLength={500} className="input" /></label>
  </div>;
}

function Timeline({ year }: { year: Year }) {
  const day = 86_400_000;
  const start = year.startDate.getTime();
  const length = Math.max(day, year.endDate.getTime() - start + day);
  return (
    <div className="relative h-12 overflow-hidden rounded bg-gray-100" aria-label={`Terms for ${year.name}`}>
      {year.terms.map((term, index) => {
        const left = Math.max(0, Math.min(100, (term.startDate.getTime() - start) / length * 100));
        const right = Math.max(left, Math.min(100, (term.endDate.getTime() - start + day) / length * 100));
        return <div key={term.id} className={`absolute inset-y-0 overflow-hidden border-r border-white px-2 py-1 text-xs text-white ${colours[index % colours.length]}`}
          style={{ left: `${left}%`, width: `${right - left}%` }} title={`${term.name}: ${formatDate(term.startDate)} – ${formatDate(term.endDate)}`}>
          <strong className="block truncate">{term.name}</strong><span className="hidden truncate sm:block">{formatDate(term.startDate)} – {formatDate(term.endDate)}</span>
        </div>;
      })}
      {!year.terms.length && <span className="absolute inset-0 flex items-center px-3 text-sm text-gray-500">No terms configured</span>}
    </div>
  );
}

function YearSection({ year, selectedProgramme, effective, canManage }: {
  year: Year; selectedProgramme: string | null; effective: boolean; canManage: boolean;
}) {
  const ownScope = year.programmeId === selectedProgramme;
  const editable = ownScope && canManage;
  const scope = year.programme ? `${year.programme.name} programme` : "School-wide";
  return (
    <section className="space-y-3 rounded-md border border-gray-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{year.name} {effective && <span className="text-xs font-normal text-blue-700">Current</span>}</h3>
          <p className="text-xs text-gray-600">{scope} · {formatDate(year.startDate)} – {formatDate(year.endDate)}</p>
          <p className="text-xs text-gray-600">{year.startedAt ? `Started ${formatDate(year.startedAt)} · calendar locked` : "Not started · setup is editable"}</p>
        </div>
        {editable && <div className="flex flex-wrap gap-2">
          {!year.current ? <form action={setCurrentAcademicYear.bind(null, year.id)}>
            <ViewFields programme={selectedProgramme} /><input type="hidden" name={`current_${year.id}`} value="1" />
            <button className="btn-secondary">Set current</button>
          </form> : year.programmeId && <form action={clearProgrammeYear.bind(null, year.id)}>
            <ViewFields programme={selectedProgramme} /><input type="hidden" name={`clear_${year.id}`} value="1" />
            <button className="btn-secondary">Use school-wide year</button>
          </form>}
        </div>}
      </div>
      <Timeline year={year} />
      {!ownScope && <p className="text-xs text-gray-600">This calendar is shown as a fallback. <Link className="text-blue-700 underline" href={url(year.programmeId)}>View it in its own scope</Link>.</p>}
      {editable && year.current && !year.startedAt && <details className="text-sm">
        <summary className="cursor-pointer font-medium text-blue-700">Start school year</summary>
        <form action={startAcademicYear.bind(null, year.id)} className="mt-2 space-y-2">
          <ViewFields programme={selectedProgramme} /><input type="hidden" name={`start_${year.id}`} value="1" />
          <p>Starting is permanent. This year&apos;s calendar and programme grade ranges will require an audited correction to change.</p>
          <label className="flex items-center gap-2"><input type="checkbox" name="confirmStart" required /> I have reviewed the school year setup.</label>
          <button className="btn-secondary">Confirm start school year</button>
        </form>
      </details>}
      {editable && <details>
        <summary className="cursor-pointer text-sm font-medium text-blue-700">Edit year and terms</summary>
        <div className="mt-3 space-y-4">
          <form action={updateAcademicYear.bind(null, year.id)} className="grid gap-3 md:grid-cols-4 md:items-end">
            <ViewFields programme={selectedProgramme} /><input type="hidden" name={`edit_year_${year.id}`} value="1" />
            <label className={field}>Name<input name="name" required maxLength={100} defaultValue={year.name} className="input" /></label>
            <label className={field}>Start date<input name="startDate" type="date" required defaultValue={formatInput(year.startDate)} className="input" /></label>
            <label className={field}>End date<input name="endDate" type="date" required defaultValue={formatInput(year.endDate)} className="input" /></label>
            <div><button className="btn-secondary">Save year</button></div>
            {year.startedAt && <CorrectionFields canCorrect />}
          </form>
          <ul className="space-y-3 text-sm">{year.terms.map((term) => <li key={term.id}>
            <details>
              <summary className="cursor-pointer">{term.name}: {formatDate(term.startDate)} – {formatDate(term.endDate)} (edit)</summary>
              <form action={updateAcademicTerm.bind(null, term.id)} className="mt-3 grid gap-3 md:grid-cols-4 md:items-end">
                <ViewFields programme={selectedProgramme} /><input type="hidden" name={`edit_term_${term.id}`} value="1" />
                <label className={field}>Term name<input name="name" required maxLength={100} defaultValue={term.name} className="input" /></label>
                <label className={field}>Start date<input name="startDate" type="date" required min={formatInput(year.startDate)} max={formatInput(year.endDate)} defaultValue={formatInput(term.startDate)} className="input" /></label>
                <label className={field}>End date<input name="endDate" type="date" required min={formatInput(year.startDate)} max={formatInput(year.endDate)} defaultValue={formatInput(term.endDate)} className="input" /></label>
                <div><button className="btn-secondary">Save term</button></div>
                {year.startedAt && <CorrectionFields canCorrect />}
              </form>
            </details>
          </li>)}</ul>
          <form action={createAcademicTerm.bind(null, year.id)} className="grid gap-3 md:grid-cols-4 md:items-end">
            <ViewFields programme={selectedProgramme} /><input type="hidden" name={`term_${year.id}`} value="1" />
            <label className={field}>Term name<input name="name" required maxLength={100} className="input" /></label>
            <label className={field}>Start date<input name="startDate" type="date" required min={formatInput(year.startDate)} max={formatInput(year.endDate)} className="input" /></label>
            <label className={field}>End date<input name="endDate" type="date" required min={formatInput(year.startDate)} max={formatInput(year.endDate)} className="input" /></label>
            <div><button className="btn-secondary">Add term</button></div>
            {year.startedAt && <CorrectionFields canCorrect />}
          </form>
        </div>
      </details>}
    </section>
  );
}

export default async function AcademicCalendar({ searchParams }: {
  searchParams: Promise<{ error?: string; saved?: string; programme?: string }>;
}) {
  const { error, saved, programme: selectedProgramme = "" } = await searchParams;
  const ctx = await getCtx();
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(ctx.role)) redirect("/?denied=1");
  const [programmes, years] = await Promise.all([
    prisma.programme.findMany({ where: { curriculum: { schoolId: ctx.schoolId } },
      include: { curriculum: true }, orderBy: [{ curriculumId: "asc" }, { name: "asc" }] }),
    prisma.academicYear.findMany({ where: { schoolId: ctx.schoolId, campusId: null },
      include: { programme: true, terms: { orderBy: { startDate: "asc" } } },
      orderBy: { startDate: "desc" } }),
  ]);
  const programme = selectedProgramme ? programmes.find((p) => p.id === selectedProgramme) : null;
  if (selectedProgramme && !programme) notFound();
  const programmeId = programme?.id ?? null;
  const canManage = canManageCalendar(ctx.role);
  const current = resolveCurrentYear(years, programmeId);
  const visible = years.filter((year) => year.programmeId === null || year.programmeId === programmeId);
  const others = visible.filter((year) => year.id !== current?.id);
  const prior = current ? others.filter((year) => year.endDate < current.startDate) : [];
  const otherYears = others.filter((year) => !prior.includes(year));
  const isAvailable = (p: (typeof programmes)[number]) => p.curriculum.active && p.active;
  const canCreate = canManage && (!programme || isAvailable(programme));
  const activeProgrammes = programmes.filter(isAvailable);
  const inactiveProgrammes = programmes.filter((p) => !isAvailable(p) && years.some((year) => year.programmeId === p.id));
  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
      <div className="min-w-0 flex-1 space-y-4">
        <Link href={ctx.role === "SUPER_ADMIN" ? "/admin/settings" : "/admin/campus-settings"} className="text-sm text-blue-700 hover:underline">← Settings overview</Link>
        <header className="card space-y-4">
          <h1 className="text-2xl font-semibold">Academic Terms</h1>
          <nav aria-label="Programme calendars" className="flex flex-wrap gap-2 border-b border-gray-200">
            <Link href={url(null)} aria-current={!programme ? "page" : undefined}
              className={`px-3 py-2 text-sm ${!programme ? "border-b-2 border-blue-600 font-semibold text-blue-700" : "text-gray-600"}`}>School</Link>
            {activeProgrammes.map((p) => <Link key={p.id} href={url(p.id)} aria-current={p.id === programmeId ? "page" : undefined}
              className={`px-3 py-2 text-sm ${p.id === programmeId ? "border-b-2 border-blue-600 font-semibold text-blue-700" : "text-gray-600"}`}>
              {p.shortName || p.name}
            </Link>)}
          </nav>
          {inactiveProgrammes.length > 0 && <details className="text-sm">
            <summary className="cursor-pointer text-gray-600">Inactive programme calendars</summary>
            <div className="mt-2 flex flex-wrap gap-3">
              {inactiveProgrammes.map((p) => <Link key={p.id} href={url(p.id)}
                aria-current={p.id === programmeId ? "page" : undefined} className="text-blue-700 underline">
                {p.shortName || p.name} (inactive)
              </Link>)}
            </div>
          </details>}
        </header>
        {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {saved && <p role="status" className="rounded bg-green-50 p-3 text-sm text-green-700">Calendar saved.</p>}
        <div className="card space-y-4">
          <div>
            <h2 className="text-lg font-semibold">{programme?.name ?? "School calendar"}</h2>
            <p className="mt-2 text-sm text-gray-600">Academic terms organise the school&apos;s reporting schedule. Current years are selected manually.</p>
          </div>
          {current ? <YearSection year={current} selectedProgramme={programmeId} effective canManage={canManage} />
            : <p className="rounded bg-gray-50 p-3 text-sm text-gray-600">No current academic year is configured for this view.</p>}
          {prior.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Prior Academic Years</h2>
            {prior.map((year) => <YearSection key={year.id} year={year} selectedProgramme={programmeId} effective={false} canManage={canManage} />)}</section>}
          {otherYears.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Other Academic Years</h2>
            {otherYears.map((year) => <YearSection key={year.id} year={year} selectedProgramme={programmeId} effective={false} canManage={canManage} />)}</section>}
        </div>
      </div>
      <aside className="w-full shrink-0 rounded-md border border-gray-200 bg-white p-4 shadow-sm xl:sticky xl:top-4 xl:w-72">
        <h2 className="text-lg font-semibold">Details</h2>
        {canCreate ? <details id="add-year" className="mt-3">
          <summary className="btn-primary cursor-pointer">Add Academic Year</summary>
          <form action={createAcademicYear} className="mt-3 space-y-3">
            <ViewFields programme={programmeId} />
            <input type="hidden" name="create_year" value="1" />
            <input type="hidden" name="programmeId" value={programmeId ?? ""} />
            <p className="text-xs text-gray-600">{programme ? `${programme.name} calendar.` : "School calendar."}</p>
            <label className={field}>Name<input name="name" required maxLength={100} className="input" /></label>
            <label className={field}>Start date<input name="startDate" type="date" required className="input" /></label>
            <label className={field}>End date<input name="endDate" type="date" required className="input" /></label>
            <button className="btn-primary">Add year</button>
          </form>
        </details> : <p className="mt-3 text-sm text-gray-600">{ctx.role !== "SUPER_ADMIN" ? "Calendars are managed by a school administrator." : "Activate this programme and its curriculum before adding years."}</p>}
        <div className="mt-4 space-y-3 border-t border-gray-200 pt-4 text-sm text-gray-600">
          <p><strong>Current academic year:</strong> Select it manually after creating the year and terms. It will not switch automatically.</p>
          <p><strong>Start school year:</strong> A school administrator starts each current year explicitly after setup. Existing years remain editable until started. A started year locks programme ranges.</p>
          <p><strong>Calendar priority:</strong> The programme&apos;s current year, then the school-wide year.</p>
          <p>Existing classes and enrollments keep their original years when the current year changes. New classes and enrollments use the current calendar.</p>
          <p>Terms cannot overlap and must fit within their academic year. Gaps are allowed.</p>
        </div>
      </aside>
    </div>
  );
}
