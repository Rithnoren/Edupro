/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { campusWhere, getCtx, scoped } from "@/lib/auth/context";
import { notFound } from "next/navigation";
import { canRead, canWrite, isAdmin } from "@/lib/auth/permissions";
import { db, type Resource } from "./types";
import { deleteAction } from "./actions";
import ConfirmDelete from "./ConfirmDelete";
import ArchiveButton from "@/app/(app)/students/ArchiveButton";
import { setStudentArchived } from "@/app/(app)/students/archive-actions";
import { ArrowUpDown, Pencil, Plus, Search } from "lucide-react";

const PER_PAGE = [5, 10, 25, 50];

function nest(path: string[], q: string): any {
  const [head, ...rest] = path;
  return rest.length ? { [head]: nest(rest, q) } : { [head]: { contains: q, mode: "insensitive" } };
}

export default async function ResourceList({
  res,
  searchParams,
}: {
  res: Resource;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const ctx = await getCtx();
  if (!canRead(ctx.role, res.key)) notFound();

  const q = (sp.q ?? "").trim();
  const per = PER_PAGE.includes(Number(sp.per)) ? Number(sp.per) : 10;
  const sort = res.sorts.find((s) => s.key === sp.sort) ?? res.sorts[0];
  const studentStatus =
    res.key === "students" && ctx.role !== "PARENT"
      ? isAdmin(ctx.role) && sp.status === "archived"
        ? { archivedAt: { not: null } }
        : { archivedAt: null }
      : {};
  const where: any = scoped(ctx, res.key, {
    ...studentStatus,
    ...(q ? { OR: res.search.map((p) => nest(p, q)) } : {}),
  });
  const include =
    res.key === "parents"
      ? {
          ...res.include,
          guardianLinks: {
            where: { student: scoped(ctx, "students") },
            include: { student: { include: { user: true } } },
          },
        }
      : res.key === "teachers"
        ? {
            ...res.include,
            subjects: { where: campusWhere(ctx) },
            classes: { where: campusWhere(ctx) },
            lessons: { where: campusWhere(ctx), include: { class: true } },
          }
        : res.include;

  const total = await db(res.model).count({ where });
  const pages = Math.max(1, Math.ceil(total / per));
  const page = Math.min(Math.max(1, Number(sp.page) || 1), pages);
  const rows: any[] = await db(res.model).findMany({
    where,
    include,
    orderBy: sort.orderBy,
    skip: (page - 1) * per,
    take: per,
  });

  const write = canWrite(ctx.role, res.key);
  const href = (over: Record<string, string | number>) => {
    const u = new URLSearchParams();
    const merged: Record<string, string | undefined> = {
      q,
      per: String(per),
      sort: sort.key,
      page: String(page),
      status: sp.status,
      ...over,
    };
    for (const [k, val] of Object.entries(merged)) if (val) u.set(k, String(val));
    return `/${res.key}?${u}`;
  };
  const from = total ? (page - 1) * per + 1 : 0;

  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">All {res.label}</h1>
        <div className="resource-actions flex items-center gap-2">
          <form className="flex items-center gap-2 rounded-full px-3 py-1.5 text-xs ring-1 ring-gray-300">
            <Search className="size-3.5" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Search from table..."
              className="w-40 bg-transparent outline-none"
            />
            <input type="hidden" name="per" value={per} />
            <input type="hidden" name="sort" value={sort.key} />
            {res.key === "students" && sp.status && <input type="hidden" name="status" value={sp.status} />}
          </form>
          <details className="relative">
            <summary
              className="flex size-8 cursor-pointer list-none items-center justify-center rounded-full bg-lamaYellow"
              title="Sort"
            >
              <ArrowUpDown className="size-4" />
            </summary>
            <div className="absolute right-0 z-10 mt-1 w-36 rounded-md bg-white p-1 text-sm shadow-lg ring-1 ring-gray-200">
              {res.sorts.map((s) => (
                <Link
                  key={s.key}
                  href={href({ sort: s.key, page: 1 })}
                  className={`block rounded px-2 py-1 hover:bg-lamaSkyLight ${s.key === sort.key ? "font-semibold" : ""}`}
                >
                  {s.label}
                </Link>
              ))}
            </div>
          </details>
          {write && (
            <Link
              href={`/${res.key}/new`}
              title={`Add ${res.singular}`}
              className="flex size-8 items-center justify-center rounded-full bg-lamaYellow"
            >
              <Plus className="size-4" />
            </Link>
          )}
        </div>
      </div>

      {sp.error && (
        <p role="alert" className="mt-3 rounded bg-red-50 p-2 text-sm text-red-600">
          {sp.error}
        </p>
      )}
      {res.key === "students" && isAdmin(ctx.role) && (
        <nav aria-label="Student status" className="mt-3 flex gap-3 text-sm">
          <Link
            href={href({ status: "active", page: 1 })}
            className={sp.status !== "archived" ? "font-semibold underline" : ""}
          >
            Active students
          </Link>
          <Link
            href={href({ status: "archived", page: 1 })}
            className={sp.status === "archived" ? "font-semibold underline" : ""}
          >
            Archived students
          </Link>
        </nav>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500">
              {res.columns.map((c) => (
                <th key={c.label} className={`py-2 font-semibold ${c.className ?? ""}`}>
                  {c.label}
                </th>
              ))}
              {write && <th className="py-2 text-right font-semibold">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-gray-100 text-sm even:bg-slate-50 hover:bg-lamaPurpleLight">
                {res.columns.map((c) => (
                  <td key={c.label} className={`py-3 pr-2 ${c.className ?? ""}`}>
                    {c.cell(row)}
                  </td>
                ))}
                {write && (
                  <td className="py-3">
                    {(res.key !== "users" ||
                      ctx.role === "SUPER_ADMIN" ||
                      !["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(row.role)) && (
                      <div className="flex items-center justify-end gap-2">
                        {!(res.key === "students" && row.archivedAt) && (
                          <Link
                            href={`/${res.key}/${row.id}/edit`}
                            aria-label="Edit"
                            className="flex size-7 items-center justify-center rounded-full bg-lamaSky"
                          >
                            <Pencil className="size-3.5" />
                          </Link>
                        )}
                        {res.key === "students" ? (
                          <ArchiveButton
                            action={setStudentArchived.bind(null, row.id, !row.archivedAt)}
                            archived={!!row.archivedAt}
                            studentId={row.id}
                          />
                        ) : (
                          <ConfirmDelete
                            action={deleteAction.bind(null, res.key, row.id)}
                            label={res.singular.toLowerCase()}
                          />
                        )}
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={res.columns.length + 1} className="py-8 text-center text-gray-500">
                  No {res.label.toLowerCase()} found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs">
        <span className="flex items-center gap-1">
          Rows per page
          {PER_PAGE.map((n) => (
            <Link
              key={n}
              href={href({ per: n, page: 1 })}
              className={`rounded px-1.5 py-0.5 ${n === per ? "bg-lamaSky font-semibold" : "hover:bg-lamaSkyLight"}`}
            >
              {n}
            </Link>
          ))}
        </span>
        {page > 1 ? (
          <Link href={href({ page: page - 1 })} className="rounded bg-lamaYellow px-3 py-1.5">
            Previous
          </Link>
        ) : (
          <span className="rounded bg-lamaYellow/50 px-3 py-1.5 text-gray-500">Previous</span>
        )}
        <span>
          Showing {from}-{Math.min(page * per, total)} of {total}
        </span>
        {Array.from({ length: Math.min(pages, 7) }, (_, i) => i + 1).map((p) => (
          <Link
            key={p}
            href={href({ page: p })}
            className={`flex size-6 items-center justify-center rounded-full ${p === page ? "bg-lamaSky font-semibold" : ""}`}
          >
            {p}
          </Link>
        ))}
        {page < pages ? (
          <Link href={href({ page: page + 1 })} className="rounded bg-lamaYellow px-3 py-1.5">
            Next
          </Link>
        ) : (
          <span className="rounded bg-lamaYellow/50 px-3 py-1.5 text-gray-500">Next</span>
        )}
      </div>
    </div>
  );
}
