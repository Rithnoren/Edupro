import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/auth/context";
import { EARLY_YEARS } from "@/lib/academic/early-years-grades";
import { levelLabel, rangeLabel } from "@/lib/academic/level-labels";
import { prisma } from "@/lib/db";
import { saveYearGroup } from "../campus-settings/actions";
import { addEarlyYearGroups, saveGradeLevels } from "./actions";

export default async function GradesLevelsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const ctx = await getCtx();
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(ctx.role)) redirect("/?denied=1");
  const { error, saved } = await searchParams;

  if (!ctx.activeCampusId) {
    return (
      <div className="space-y-4">
        <Link href="/admin/settings" className="text-sm text-blue-700 hover:underline">
          ← Settings overview
        </Link>
        <div className="card space-y-2">
          <h1 className="text-xl font-semibold">Grades &amp; Levels</h1>
          <p className="text-sm text-gray-600">No active campus is configured for this school.</p>
        </div>
      </div>
    );
  }

  const campus = await prisma.campus.findFirstOrThrow({
    where: { id: ctx.activeCampusId, schoolId: ctx.schoolId, active: true },
    include: {
      grades: {
        orderBy: { level: "asc" },
        include: {
          programmes: { select: { programmeId: true } },
        },
      },
    },
  });
  const allCurricula = await prisma.curriculum.findMany({
    where: {
      schoolId: ctx.schoolId,
      active: true,
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      programmes: {
        orderBy: [{ gradeFrom: "asc" }, { name: "asc" }],
        select: {
          id: true,
          code: true,
          name: true,
          shortName: true,
          gradeFrom: true,
          gradeTo: true,
          levelTerm: true,
          active: true,
        },
      },
    },
  });
  const curricula = allCurricula
    .map((curriculum) => ({ ...curriculum, programmes: curriculum.programmes.filter((programme) => programme.active) }))
    .filter((curriculum) => curriculum.programmes.length > 0);
  const programmes = curricula.flatMap((curriculum) => curriculum.programmes);
  const visibleGrades = campus.grades.filter((grade) =>
    programmes.some((programme) => grade.level >= programme.gradeFrom && grade.level <= programme.gradeTo),
  );
  const missingEarlyYears = EARLY_YEARS.some((item) => !campus.grades.some((grade) => grade.level === item.level));
  const selectedMappings = new Set(
    campus.grades.flatMap((grade) => grade.programmes.map((mapping) => `${mapping.programmeId}:${grade.id}`)),
  );
  const configuredProgrammes = new Set(
    campus.grades.flatMap((grade) => grade.programmes.map((mapping) => mapping.programmeId)),
  );

  return (
    <div className="space-y-4">
      <Link
        href={ctx.role === "SUPER_ADMIN" ? "/admin/settings" : "/admin/campus-settings"}
        className="text-sm text-blue-700 hover:underline"
      >
        ← {ctx.role === "SUPER_ADMIN" ? "Settings overview" : "School profile"}
      </Link>
      <div className="card space-y-1">
        <h1 className="text-xl font-semibold">Years &amp; Levels</h1>
        <p className="text-sm text-gray-600">Grades &amp; Levels · {campus.name}</p>
      </div>
      {missingEarlyYears && (
        <form
          action={addEarlyYearGroups.bind(null, campus.id)}
          className="card flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <p className="font-medium">Add Early Years</p>
            <p className="text-sm text-gray-500">Create Nursery, Pre-K, and Kindergarten year groups.</p>
          </div>
          <button className="btn-primary">Add Early Years</button>
        </form>
      )}
      {error && (
        <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-600">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-700">
          Grade levels saved.
        </p>
      )}

      <section className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-4 py-3">
          <h2 className="font-semibold">Years &amp; Levels Overview</h2>
          <p className="mt-1 text-xs text-gray-500">
            Only available programmes are shown. Check the levels each programme uses here.
          </p>
        </div>

        {programmes.length === 0 ? (
          <div className="p-5 text-sm text-gray-500">
            Enable at least one programme in{" "}
            <Link href="/admin/settings/academic-functions" className="text-blue-700 underline">
              Key Academic Functions
            </Link>{" "}
            before configuring grade levels.
          </div>
        ) : visibleGrades.length === 0 ? (
          <div className="p-5 text-sm text-gray-500">
            No year groups are available. Add year groups below before continuing.
          </div>
        ) : (
          <form action={saveGradeLevels.bind(null, campus.id)}>
            {programmes.map((programme) => (
              <input key={programme.id} type="hidden" name="programmeId" value={programme.id} />
            ))}
            <div className="overflow-x-auto">
              <table className="w-full min-w-max border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 text-xs text-slate-500">
                    <th
                      rowSpan={2}
                      className="sticky left-0 z-20 border-r border-b border-gray-200 bg-slate-50 px-4 py-2 text-left"
                    >
                      Grade / year group
                    </th>
                    {curricula.map((curriculum) => (
                      <th
                        key={curriculum.id}
                        colSpan={curriculum.programmes.length}
                        className="border-r border-b border-gray-200 px-3 py-2 text-center font-medium"
                      >
                        {curriculum.name}
                      </th>
                    ))}
                  </tr>
                  <tr className="bg-slate-50 text-[11px] text-slate-600">
                    {programmes.map((programme) => (
                      <th
                        key={programme.id}
                        className="min-w-40 border-r border-b border-gray-200 px-3 py-2 font-medium"
                      >
                        <span className="block">{programme.shortName ?? programme.name}</span>
                        <span className="block font-normal text-slate-400">
                          {rangeLabel(
                            programme.levelTerm,
                            programme.gradeFrom,
                            programme.gradeTo,
                            (level) => campus.grades.find((grade) => grade.level === level)?.name,
                          )}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleGrades.map((grade) => (
                    <tr key={grade.id} className="border-b border-gray-100 last:border-b-0">
                      <th className="sticky left-0 z-10 border-r border-gray-200 bg-white px-4 py-2 text-left font-medium">
                        {grade.name}
                        <span className="ml-2 text-[11px] font-normal text-slate-400">Level {grade.level}</span>
                      </th>
                      {programmes.map((programme) => {
                        const eligible = grade.level >= programme.gradeFrom && grade.level <= programme.gradeTo;
                        const value = `${programme.id}:${grade.id}`;
                        return (
                          <td
                            key={programme.id}
                            className={`h-12 border-r border-gray-100 px-3 py-2 ${eligible ? "bg-blue-50/30" : "bg-gray-50"}`}
                          >
                            {eligible && (
                              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                                <input
                                  type="checkbox"
                                  name="mapping"
                                  value={value}
                                  defaultChecked={
                                    selectedMappings.has(value) || !configuredProgrammes.has(programme.id)
                                  }
                                  className="size-4"
                                />
                                <span>{levelLabel(programme.levelTerm, grade.level, grade.name)}</span>
                              </label>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-gray-200 px-4 py-3">
              <p className="text-xs text-gray-500">
                Unchecked grades will be unavailable for this campus. Select at least one grade per programme.
              </p>
              <div className="flex items-center gap-2">
                {ctx.role === "SUPER_ADMIN" && (
                  <Link href="/admin/settings/academic-functions" className="btn-secondary">
                    Edit programmes
                  </Link>
                )}
                <button className="btn-primary">Save changes</button>
              </div>
            </div>
          </form>
        )}
      </section>
      <details className="card">
        <summary className="cursor-pointer font-semibold">Manage campus year groups</summary>
        <div className="mt-4 space-y-3">
          <p className="text-sm text-gray-600">
            Add or rename year groups for this campus. Order determines their progression.
          </p>
          {campus.grades.map((grade) => (
            <form
              key={grade.id}
              action={saveYearGroup.bind(null, campus.id, grade.id)}
              className="flex flex-wrap items-end gap-2"
            >
              <label className="flex flex-col gap-1 text-sm">
                Order
                <input
                  name="level"
                  type="number"
                  min={-2}
                  max={99}
                  required
                  defaultValue={grade.level}
                  className="input w-24"
                />
              </label>
              <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
                Name
                <input name="name" maxLength={100} required defaultValue={grade.name} className="input" />
              </label>
              <button className="btn-secondary">Update</button>
            </form>
          ))}
          <form
            action={saveYearGroup.bind(null, campus.id, null)}
            className="flex flex-wrap items-end gap-2 border-t pt-3"
          >
            <label className="flex flex-col gap-1 text-sm">
              Order
              <input name="level" type="number" min={-2} max={99} required className="input w-24" />
            </label>
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
              New year group
              <input name="name" maxLength={100} required className="input" />
            </label>
            <button className="btn-primary">Add</button>
          </form>
        </div>
      </details>
    </div>
  );
}
