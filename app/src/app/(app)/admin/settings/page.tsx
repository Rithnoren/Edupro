import Link from "next/link";
import { PlusCircle } from "lucide-react";
import { settingsGroups } from "./menu";

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-start">
      <div className="min-w-0 flex-1 space-y-3">
        <div className="rounded-md border border-gray-200 bg-white px-5 py-4 shadow-sm">
          <h1 className="text-2xl font-semibold text-slate-900">Settings</h1>
        </div>
        <div className="space-y-6 rounded-md border border-gray-200 bg-white p-5 shadow-sm">
          {settingsGroups.map((group) => (
            <section key={group.title}>
              <h2 className="mb-2 text-sm font-semibold text-slate-900">{group.title}</h2>
              <div className="overflow-hidden rounded-md border border-gray-200">
                {group.items.map((item) => {
                  const content = (
                    <>
                      <span className="font-medium">{item.label}</span>
                      {item.description && <span className="block text-xs text-slate-500">{item.description}</span>}
                      {!item.href && <span className="ml-2 text-xs text-slate-400">Coming soon</span>}
                    </>
                  );
                  const className = "block border-b border-gray-100 px-3 py-2 text-sm last:border-b-0";
                  return item.href ? (
                    <Link key={item.label} href={item.href} className={`${className} text-slate-900 hover:bg-slate-50`}>
                      {content}
                    </Link>
                  ) : (
                    <div key={item.label} className={`${className} text-slate-500`}>{content}</div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
      <aside className="w-full shrink-0 rounded-md border border-gray-200 bg-white shadow-sm xl:sticky xl:top-4 xl:w-60" aria-label="Settings details">
        <h2 className="border-b border-gray-200 px-4 py-3 text-sm font-semibold text-slate-900">Details</h2>
        <div className="space-y-3 p-4">
          <Link href="/users/new" className="inline-flex items-center gap-2 rounded bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-700">
            <PlusCircle className="size-4" /> Add User
          </Link>
          <p className="border-t border-gray-100 pt-3 text-xs leading-5 text-slate-500">
            Select an available setting to configure your school. Additional settings are coming soon.
          </p>
        </div>
      </aside>
    </div>
  );
}
