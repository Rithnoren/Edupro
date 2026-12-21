import { getCtx } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import { languages, profileOf, profileString, themeOf } from "@/lib/school-settings";
import Link from "next/link";
import { saveSettings, saveTheme } from "../actions";

const label = "text-sm flex flex-col gap-1";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; themeSaved?: string }> }) {
  const { error, saved, themeSaved } = await searchParams;
  const ctx = await getCtx();
  const school = await prisma.school.findUniqueOrThrow({ where: { id: ctx.schoolId } });
  const profile = profileOf(school.settings);
  const value = (key: string, fallback = "") => profileString(profile, key, fallback);
  const additional = Array.isArray(profile.additionalLanguages) ? profile.additionalLanguages : [];

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/admin/settings" className="text-sm text-blue-700 hover:underline">← Settings overview</Link>
      <h1 className="my-4 rounded-xl bg-white p-4 text-xl font-semibold shadow-sm">School Settings</h1>
      {error && <p role="alert" className="mb-4 rounded bg-red-50 p-2 text-sm text-red-600">{error}</p>}
      <form id="appearance" action={saveTheme} className="card mb-4 flex flex-col items-start gap-3">
        <h2 className="text-lg font-semibold">Appearance</h2>
        <p className="text-sm text-gray-600">Choose the theme for your school, including the login page.</p>
        {themeSaved && <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-700">Theme saved.</p>}
        <label className={label}>School theme
          <select name="theme" defaultValue={themeOf(school.settings)} className="input">
            <option value="classic">Classic</option>
            <option value="purple">Purple</option>
          </select>
        </label>
        <button className="btn-primary">Save theme</button>
      </form>
      <form action={saveSettings} className="card flex flex-col gap-6">
        {saved && <p role="status" className="rounded bg-green-50 p-2 text-sm text-green-700">Settings saved.</p>}

        <section id="school-name" className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">School Information</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <label className={`${label} md:col-span-2`}>School name *<input name="name" required maxLength={200} defaultValue={school.name} className="input" /></label>
            <label className={label}>IB school code<input name="ibCode" maxLength={200} defaultValue={value("ibCode")} className="input" /></label>
          </div>
          <fieldset><legend className="mb-1 text-sm">Session</legend>
            {([["may", "May"], ["november", "November"]] as const).map(([v, text]) => <label key={v} className="mr-4 text-sm"><input type="radio" name="session" value={v} defaultChecked={value("session", "may") === v} /> {text}</label>)}
          </fieldset>
          <fieldset><legend className="mb-1 text-sm">Language of instruction</legend>
            {languages.map(([v, text]) => <label key={v} className="mr-4 inline-block text-sm"><input type="radio" name="instructionLanguage" value={v} defaultChecked={value("instructionLanguage", "en") === v} /> {text}</label>)}
          </fieldset>
          <fieldset><legend className="mb-1 text-sm">Additional languages</legend>
            {languages.map(([v, text]) => <label key={v} className="mr-4 inline-block text-sm"><input type="checkbox" name="additionalLanguages" value={v} defaultChecked={additional.includes(v)} /> {text}</label>)}
          </fieldset>
          <fieldset><legend className="mb-1 text-sm">Grammar checker language</legend>
            {([["none", "Do not check grammar"], ["en-US", "English US"], ["en-GB", "English GB"]] as const).map(([v, text]) => <label key={v} className="mr-4 text-sm"><input type="radio" name="grammarLanguage" value={v} defaultChecked={value("grammarLanguage", "none") === v} /> {text}</label>)}
          </fieldset>
          <p className="text-xs text-gray-500">Session and language choices are saved preferences. They do not change calendars, translate the app or enable grammar checking.</p>
        </section>

        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Contact Information</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {([["address", "Address"], ["address2", "Address II"], ["city", "City"], ["state", "State/Province"], ["postalCode", "Postal code"], ["country", "Country"], ["phone", "Phone"]] as const).map(([key, text]) =>
              <label key={key} className={label}>{text}<input name={key} maxLength={200} defaultValue={value(key)} className="input" /></label>)}
            <label className={label}>Time zone (IANA)<input name="timezone" required defaultValue={school.timezone} className="input" placeholder="Asia/Phnom_Penh" /></label>
          </div>
          <p className="text-xs text-gray-500">The time zone is saved as a school preference; existing date and time displays are not converted automatically.</p>
        </section>

        <section className="flex flex-col gap-5">
          <h2 className="text-lg font-semibold">Insignia &amp; Logo</h2>
          {([["schoolLogo", "School logo", "Shown on the login page and dashboard."], ["navigationLogo", "Top navigation", "Shown in the signed-in header."], ["printLogo", "Print logo", "Saved for future reports; report printing is not yet available."]] as const).map(([key, text, description]) => (
            <div key={key} className="flex flex-col gap-2">
              <h3 className="font-medium">{text}</h3>
              <p className="text-xs text-gray-500">{description} PNG, JPEG or GIF; maximum 200 KB each.</p>
              {value(key) && (
                // Uploaded images are stored as data URLs rather than remote optimized assets.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={value(key)} alt={`${text} preview`} className="h-20 w-40 rounded border object-contain" />
              )}
              <label className={label}>Upload {text.toLowerCase()}<input type="file" name={key} accept="image/png,image/jpeg,image/gif" className="text-sm" /></label>
              {value(key) && <label className="text-sm"><input type="checkbox" name={`remove_${key}`} /> Remove uploaded {text.toLowerCase()} on save</label>}
            </div>
          ))}
          <fieldset><legend className="mb-1 text-sm">Logo type</legend>
            {([["square", "Square format"], ["wide", "Wide format"]] as const).map(([v, text]) => <label key={v} className="mr-4 text-sm"><input type="radio" name="logoFormat" value={v} defaultChecked={value("logoFormat", "square") === v} /> {text}</label>)}
          </fieldset>
          <fieldset><legend className="mb-1 text-sm">Top navigation appearance</legend>
            <label className="mr-4 text-sm"><input type="radio" name="showSchoolName" value="yes" defaultChecked={profile.showSchoolName !== false} /> Show school name</label>
            <label className="text-sm"><input type="radio" name="showSchoolName" value="no" defaultChecked={profile.showSchoolName === false} /> Hide school name</label>
          </fieldset>
          <label className={label}>Existing logo URL (used if no school logo is uploaded)<input name="logoUrl" defaultValue={school.logoUrl ?? ""} className="input" placeholder="https://..." /></label>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Login Page</h2>
          <label className="text-sm"><input type="checkbox" name="showLoginMessage" defaultChecked={profile.showLoginMessage === true} /> Show a custom message on the login page</label>
          <label className={label}>Custom login message<textarea name="loginMessage" rows={3} maxLength={2000} defaultValue={value("loginMessage")} className="input" /></label>
        </section>

        <div className="flex items-center justify-end gap-4 border-t pt-4"><button className="btn-primary">Save changes</button><Link href="/admin/settings" className="text-sm text-red-600 hover:underline">Cancel</Link></div>
      </form>
    </div>
  );
}
