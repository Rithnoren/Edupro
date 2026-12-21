import Link from "next/link";
import { prisma } from "@/lib/db";
import { programmeCatalog } from "@/lib/academic/programme-catalog";
import { superAdmin } from "../../shared";
import { createCatalogueProgramme, saveProgrammeSettings } from "./actions";

type Programme = { id: string; code: string; name: string; shortName: string | null; active: boolean; gradeFrom: number; gradeTo: number };
type Item = { code: string; name: string; shortName: string };

function ProgrammeForm({ item, programme, curriculumCode, curriculumActive }: {
  item: Item; programme?: Programme; curriculumCode: string; curriculumActive: boolean;
}) {
  const action = programme
    ? saveProgrammeSettings.bind(null, programme.id)
    : createCatalogueProgramme.bind(null, curriculumCode, item.code);
  return (
    <form action={action} className="space-y-2 rounded-md border border-gray-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{item.name}</h3>
        {programme ? (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={programme.active} /> Enabled</label>
        ) : <span className="text-sm text-gray-500">Not configured</span>}
      </div>
      {programme && !curriculumActive && <p className="text-xs text-amber-700">The parent curriculum is inactive.</p>}
      <div className="grid gap-3 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">Short name
          <input name="shortName" className="input" required maxLength={50} defaultValue={programme?.shortName ?? item.shortName} />
        </label>
        <label className="flex flex-col gap-1 text-sm md:col-span-2">Full title
          <input name="name" className="input" required maxLength={200} defaultValue={programme?.name ?? item.name} />
        </label>
      </div>
      {programme && <div className="space-y-2 border-t pt-2">
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm">School range from
            <input name="gradeFrom" type="number" min={-2} max={99} required className="input w-28" defaultValue={programme.gradeFrom} />
          </label>
          <label className="flex flex-col gap-1 text-sm">School range to
            <input name="gradeTo" type="number" min={-2} max={99} required className="input w-28" defaultValue={programme.gradeTo} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="correction" /> Confirm started-year range correction</label>
        <label className="flex flex-col gap-1 text-sm">Correction reason (10–500 characters)
          <input name="correctionReason" maxLength={500} className="input" />
        </label>
      </div>}
      <button className="btn-secondary">{programme ? "Save programme" : "Configure and enable"}</button>
    </form>
  );
}

export default async function AcademicFunctionsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const ctx = await superAdmin();
  const { error, saved } = await searchParams;
  const curricula = await prisma.curriculum.findMany({ where: { schoolId: ctx.schoolId },
    include: { programmes: { orderBy: { name: "asc" } } }, orderBy: { name: "asc" } });
  const knownCurricula = new Set(programmeCatalog.map((item) => item.code));
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Link href="/admin/settings" className="text-sm text-blue-700 hover:underline">← Settings overview</Link>
      <h1 className="rounded-xl bg-white p-4 text-xl font-semibold shadow-sm">Key Academic Functions</h1>
      <div className="card space-y-3">
        <p className="text-sm text-gray-600">Configure your school&apos;s programmes. Existing classes and historical records remain available.</p>
        <p className="text-sm text-gray-600">Choose the available programmes, then assign their grade levels in <Link href="/admin/grades-levels" className="text-blue-700 underline">Grades &amp; Levels</Link>. Configure grading scales in <Link href="/admin/curricula" className="text-blue-700 underline">Curricula &amp; Grading</Link>.</p>
        {saved && <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-700">Programme settings saved.</p>}
        {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-600">{error}</p>}
        {programmeCatalog.map((group) => {
          const current = curricula.find((row) => row.code === group.code);
          const known = new Set(group.programmes.map((item) => item.code));
          const extras = current?.programmes.filter((item) => !known.has(item.code)) ?? [];
          return (
            <section key={group.code} className="space-y-3 border-t pt-4">
              <h2 className="text-lg font-semibold">{current?.name ?? group.name}</h2>
              {group.programmes.map((item) => <ProgrammeForm key={item.code} item={item}
                programme={current?.programmes.find((row) => row.code === item.code)}
                curriculumCode={group.code} curriculumActive={current?.active ?? true} />)}
              {extras.map((item) => <ProgrammeForm key={item.id} item={{ ...item, shortName: item.shortName ?? item.code }}
                programme={item} curriculumCode={group.code} curriculumActive={current?.active ?? true} />)}
            </section>
          );
        })}
        {curricula.filter((group) => !knownCurricula.has(group.code)).map((group) => (
          <section key={group.id} className="space-y-3 border-t pt-4">
            <h2 className="text-lg font-semibold">{group.name}</h2>
            {group.programmes.map((item) => <ProgrammeForm key={item.id} item={{ ...item, shortName: item.shortName ?? item.code }}
              programme={item} curriculumCode={group.code} curriculumActive={group.active} />)}
          </section>
        ))}
      </div>
    </div>
  );
}
