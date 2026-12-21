import { redirect } from "next/navigation";
import Link from "next/link";
import { getCtx } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import { jsonObject, profileString } from "@/lib/school-settings";
import { saveCampusSettings } from "./actions";

const label = "flex flex-col gap-1 text-sm";

export default async function SchoolProfilePage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const ctx = await getCtx();
  if (!["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(ctx.role)) redirect("/?denied=1");
  const { error, saved } = await searchParams;
  if (!ctx.activeCampusId) return <div className="card"><h1 className="text-xl font-semibold">School profile</h1><p className="mt-2 text-sm">No active campus is configured for this school.</p></div>;
  const campus = await prisma.campus.findFirstOrThrow({
    where: { id: ctx.activeCampusId, schoolId: ctx.schoolId, active: true },
  });
  const settings = jsonObject(campus.settings);
  const value = (key: string) => profileString(settings, key);

  return <div className="mx-auto max-w-4xl space-y-4">
    <h1 className="card text-xl font-semibold">{campus.name} · School profile</h1>
    {error && <p role="alert" className="rounded bg-red-50 p-2 text-sm text-red-600">{error}</p>}
    {saved && <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-700">Contact information saved.</p>}
    <form action={saveCampusSettings.bind(null, campus.id)} className="card flex flex-col gap-4">
      <h2 className="text-lg font-semibold">School contact information</h2>
      <p className="text-xs text-gray-500">Contact details for your school. Branding and preferences are in School Settings.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <label className={label}>Name *<input name="name" required maxLength={200} defaultValue={campus.name} className="input" /></label>
        <label className={label}>Code<input disabled value={campus.code} className="input" /></label>
        <label className={label}>Principal<input name="principal" maxLength={200} defaultValue={value("principal")} className="input" /></label>
        <label className={label}>Email<input name="email" type="email" maxLength={200} defaultValue={value("email")} className="input" /></label>
        <label className={label}>Address<input name="address" maxLength={200} defaultValue={campus.address ?? ""} className="input" /></label>
        {([["address2", "Address II"], ["city", "City"], ["state", "State/Province"], ["postalCode", "Postal code"], ["country", "Country"]] as const).map(([key, text]) =>
          <label key={key} className={label}>{text}<input name={key} maxLength={200} defaultValue={value(key)} className="input" /></label>)}
        <label className={label}>Phone<input name="phone" maxLength={200} defaultValue={campus.phone ?? ""} className="input" /></label>
      </div>
      <div><button className="btn-primary">Save contact information</button></div>
    </form>
    <Link href="/admin/grades-levels" className="card block text-sm text-blue-700 hover:underline">
      Manage your grades and levels on the Grades &amp; Levels page.
    </Link>
  </div>;
}
