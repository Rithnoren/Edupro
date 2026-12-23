import { getCtx } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import { rangeLabel } from "@/lib/academic/level-labels";
import { saveBoundaries, saveCurriculum, saveProgramme, toggleCurriculum } from "./actions";

export default async function CurriculaPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const ctx = await getCtx();
  const canEdit = ctx.role === "SUPER_ADMIN";
  const curricula = await prisma.curriculum.findMany({
    where: { schoolId: ctx.schoolId },
    orderBy: { code: "asc" },
    include: {
      programmes: {
        orderBy: { gradeFrom: "asc" },
        include: { boundaries: { orderBy: { minPercent: "asc" } }, _count: { select: { classes: true } } },
      },
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold">Curricula &amp; Grading</h1>
      {error && (
        <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-600">
          {error}
        </p>
      )}
      {!canEdit && (
        <p className="text-sm text-gray-500">Only the school administrator can change curriculum settings.</p>
      )}

      {curricula.map((c) => (
        <section key={c.id} className="card">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">
              {c.name} <span className="text-xs text-gray-400">({c.code})</span>
            </h2>
            {canEdit && (
              <form action={toggleCurriculum.bind(null, c.id)}>
                <button
                  className={`cursor-pointer rounded px-2 py-1 text-xs ${c.active ? "bg-lamaSky" : "bg-gray-200"}`}
                >
                  {c.active ? "Active" : "Inactive"}
                </button>
              </form>
            )}
          </div>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            {c.programmes.map((p) => (
              <div key={p.id} className="rounded-lg border border-gray-100 p-3">
                <div className="flex justify-between text-sm">
                  <b>{p.name}</b>
                  <span className="text-xs text-gray-500">
                    {rangeLabel(p.levelTerm, p.gradeFrom, p.gradeTo)} · {p._count.classes} classes
                  </span>
                </div>
                {canEdit ? (
                  <form action={saveBoundaries.bind(null, p.id)} className="mt-2 flex flex-col gap-2">
                    <label className="text-xs text-gray-500">
                      Grade boundaries (one per line: minPercent,grade,points,descriptor)
                    </label>
                    <textarea
                      name="boundaries"
                      rows={Math.min(10, p.boundaries.length + 1)}
                      className="input font-mono text-xs"
                      defaultValue={p.boundaries
                        .map((b) => [b.minPercent, b.grade, b.points ?? "", b.descriptor ?? ""].join(","))
                        .join("\n")}
                    />
                    <div>
                      <button className="btn-secondary">Save boundaries</button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-2 text-xs text-gray-600">
                    {p.boundaries.map((b) => `${b.minPercent}%→${b.grade}`).join("  ·  ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}

      {canEdit && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form action={saveCurriculum} className="card flex flex-col gap-3">
            <h2 className="font-semibold">Add curriculum</h2>
            <input name="code" placeholder="Code, e.g. AP" required className="input" />
            <input name="name" placeholder="Name, e.g. Advanced Placement" required className="input" />
            <div>
              <button className="btn-primary">Add curriculum</button>
            </div>
          </form>
          <form action={saveProgramme} className="card flex flex-col gap-3">
            <h2 className="font-semibold">Add programme</h2>
            <select name="curriculumId" required className="input" defaultValue="">
              <option value="" disabled>
                Curriculum
              </option>
              {curricula.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input name="code" placeholder="Code, e.g. MYP" required className="input" />
              <input name="name" placeholder="Programme name" required className="input" />
              <input
                name="gradeFrom"
                type="number"
                min={-2}
                max={99}
                placeholder="From grade"
                required
                className="input"
              />
              <input name="gradeTo" type="number" min={-2} max={99} placeholder="To grade" required className="input" />
            </div>
            <div>
              <button className="btn-primary">Add programme</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
