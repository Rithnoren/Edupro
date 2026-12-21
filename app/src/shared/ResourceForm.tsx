/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import type { Ctx } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import type { Resource } from "@/shared";

export default async function ResourceForm({
  res, ctx, action, values, error, editing,
}: {
  res: Resource;
  ctx: Ctx;
  action: (fd: FormData) => Promise<void>;
  values: Record<string, any>;
  error?: string;
  editing: boolean;
}) {
  const campuses =
    !editing && !res.campusFrom && !ctx.activeCampusId
      ? await prisma.campus.findMany({ where: { schoolId: ctx.schoolId, id: { in: ctx.allowedCampusIds }, active: true }, orderBy: { name: "asc" } })
      : [];
  const options = await Promise.all(res.fields.map((f) =>
    f.options ? f.options(ctx, typeof values[f.name] === "string" ? values[f.name] : undefined) : []));

  return (
    <form action={action} className="card max-w-3xl flex flex-col gap-4">
      <h1 className="text-lg font-semibold">{editing ? "Update" : "Create a new"} {res.singular.toLowerCase()}</h1>
      {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap gap-4">
        {campuses.length > 0 && (
          <label className="flex flex-col gap-1 text-sm w-full md:w-[calc(50%-0.5rem)]">
            Campus *
            <select name="campusId" required className="input" defaultValue="">
              <option value="" disabled>Select campus</option>
              {campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        {res.fields.map((f, i) => {
          const v = values[f.name];
          const w = f.half ? "w-full md:w-[calc(50%-0.5rem)]" : "w-full";
          const label = <>{f.label}{f.required ? " *" : ""}</>;
          return (
            <label key={f.name} className={`flex flex-col gap-1 text-sm ${w}`}>
              {f.type === "checkbox" ? (
                <span className="flex items-center gap-2 pt-6">
                  <input type="checkbox" name={f.name} defaultChecked={editing ? !!v : true} className="size-4" /> {f.label}
                </span>
              ) : (
                <>
                  {label}
                  {f.type === "textarea" ? (
                    <textarea name={f.name} defaultValue={v ?? ""} required={f.required} rows={4} className="input" />
                  ) : f.type === "select" ? (
                    <select name={f.name} defaultValue={v ?? ""} required={f.required} className="input">
                      <option value="">{f.required ? "Select..." : "None"}</option>
                      {options[i].map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : f.type === "multiselect" ? (
                    <select name={f.name} multiple defaultValue={v ?? []} className="input h-28">
                      {options[i].map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : (
                    <input
                      name={f.name}
                      type={f.type === "datetime" ? "datetime-local" : f.type}
                      defaultValue={f.type === "password" ? "" : (v ?? "")}
                      required={f.required || (f.type === "password" && !editing)}
                      minLength={f.min}
                      step={f.type === "number" ? "any" : undefined}
                      autoComplete={f.type === "password" ? "new-password" : undefined}
                      className="input"
                    />
                  )}
                </>
              )}
              {f.hint && <span className="text-[11px] text-gray-400">{f.hint}</span>}
            </label>
          );
        })}
      </div>
      <div className="flex gap-3">
        <button className="btn-primary">{editing ? "Update" : "Create"}</button>
        <Link href={`/${res.key}`} className="btn-secondary">Cancel</Link>
      </div>
    </form>
  );
}
