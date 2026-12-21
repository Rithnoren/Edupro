import { getCtx } from "@/lib/auth/context";
import { roleLabel } from "@/lib/auth/roles";
import { saveProfile } from "./actions";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { error, saved } = await searchParams;
  const ctx = await getCtx();

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-2xl font-semibold">My Profile</h1>
      <form action={saveProfile} className="card flex flex-col gap-5">
        {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {saved && <p role="status" className="rounded bg-green-50 p-3 text-sm text-green-700">Profile saved.</p>}
        <label className="flex flex-col gap-1 text-sm">
          Full name
          <input name="name" required maxLength={200} defaultValue={ctx.name} autoComplete="name" className="input" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input name="email" type="email" required maxLength={254} defaultValue={ctx.email} autoComplete="email" className="input" />
        </label>
        <p className="text-sm text-gray-600">Role: {roleLabel(ctx.role)}</p>
        <label className="flex flex-col gap-1 text-sm">
          Current password
          <input name="currentPassword" type="password" autoComplete="current-password" className="input" aria-describedby="password-help" />
        </label>
        <p id="password-help" className="-mt-3 text-xs text-gray-500">Required only when changing your sign-in email.</p>
        <div><button className="btn-primary">Save profile</button></div>
      </form>
    </div>
  );
}
