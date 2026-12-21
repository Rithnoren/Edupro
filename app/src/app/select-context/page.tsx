import { redirect } from "next/navigation";
import { Building2, Search } from "lucide-react";
import { getSession } from "@/lib/auth/context";
import { roleLabel } from "@/lib/auth/roles";
import { multiTenantEnabled } from "@/lib/tenancy/flag";
import { userContexts } from "@/lib/tenancy/select";
import type { TenantContext } from "@/lib/tenancy/contexts";
import { chooseContext } from "./actions";

export default async function SelectContextPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; error?: string }>;
}) {
  if (!multiTenantEnabled()) redirect("/");
  const session = await getSession();
  if (!session) redirect("/login");
  const { q = "", error } = await searchParams;
  const { all, available } = await userContexts(session.uid);
  if (available.length === 1 && all.length === 1) redirect("/api/v1/me/contexts/refresh");

  const term = q.trim().toLowerCase();
  const shown = term
    ? all.filter((c) =>
        [c.organizationName, c.schoolName, c.campusName].some((name) => name.toLowerCase().includes(term)),
      )
    : all;
  const organizations = new Set(all.map((c) => c.organizationId));
  const groups = new Map<string, { title: string; items: TenantContext[] }>();
  for (const context of shown) {
    const key = `${context.organizationId}:${context.schoolId}`;
    const title = organizations.size > 1 ? `${context.organizationName} / ${context.schoolName}` : context.schoolName;
    groups.set(key, { title, items: [...(groups.get(key)?.items ?? []), context] });
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl p-6">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">Choose a campus</h1>
          <p className="text-sm text-gray-500">You can switch at any time from the account menu.</p>
        </div>
        <form action="/api/logout" method="post">
          <button className="cursor-pointer rounded-md px-3 py-2 text-sm text-gray-700 ring-1 ring-gray-300 hover:bg-lamaSkyLight">
            Log out
          </button>
        </form>
      </div>

      {error === "denied" && (
        <p role="alert" className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
          You no longer have access to that campus.
        </p>
      )}
      {all.length === 0 && (
        <p className="rounded-md bg-gray-50 p-4 text-sm text-gray-600">
          No campus is assigned to your account. Contact your administrator.
        </p>
      )}

      {all.length > 0 && (
        <form className="mb-6 flex items-center gap-2 rounded-full px-3 py-1.5 text-sm ring-1 ring-gray-300">
          <Search className="size-4" aria-hidden="true" />
          <input
            name="q"
            defaultValue={q}
            placeholder="Search schools and campuses..."
            aria-label="Search schools and campuses"
            className="w-full bg-transparent outline-none"
          />
        </form>
      )}
      {all.length > 0 && shown.length === 0 && <p className="text-sm text-gray-600">No campus matches your search.</p>}

      <div className="space-y-6">
        {[...groups.entries()].map(([key, group]) => (
          <section key={key} aria-label={group.title}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-medium text-gray-700">
              <Building2 className="size-4" aria-hidden="true" />
              {group.title}
            </h2>
            <ul className="space-y-2">
              {group.items.map((context) => (
                <li key={context.campusId}>
                  <form action={chooseContext}>
                    <input type="hidden" name="campusId" value={context.campusId} />
                    <button
                      disabled={!context.available}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 text-left hover:bg-lamaSkyLight disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-white"
                    >
                      <span className="font-medium">{context.campusName}</span>
                      <span className="text-xs text-gray-500">
                        {roleLabel(context.role)}
                        {context.available ? "" : " - inactive, unavailable"}
                      </span>
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
