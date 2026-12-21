"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3, Building2, CalendarCheck, CalendarDays, ClipboardList, FileText, GraduationCap,
  House, Layers, LogOut, Megaphone, NotebookText, School, Settings, UserCircle, Users,
  UsersRound, Wallet, BookOpen, Contact, ArrowLeft, ArrowLeftRight, Blocks, BookMarked,
  Cable, CalendarRange, ChevronDown, Code2, Compass, FileUp, Flag, Landmark, ShieldCheck,
} from "lucide-react";
import { schoolSettingsItems, settingsGroups } from "@/app/(app)/admin/settings/menu";

const ICONS = {
  home: House, teachers: GraduationCap, students: Users, parents: UsersRound, users: UserCircle,
  subjects: BookOpen, classes: School, lessons: NotebookText, exams: FileText, assignments: ClipboardList,
  results: BarChart3, attendance: CalendarCheck, events: CalendarDays, announcements: Megaphone,
  campuses: Building2, curricula: Layers, settings: Settings, finance: Wallet, staff: Contact,
} as const;

export type NavItem = { icon: keyof typeof ICONS; label: string; href: string };
export type NavGroup = { title: string; items: NavItem[] };

export default function Sidebar({ groups, schoolName, canUseSettings }: { groups: NavGroup[]; schoolName: string; canUseSettings: boolean }) {
  const path = usePathname();
  const [schoolSettingsExpanded, setSchoolSettingsExpanded] = useState<boolean | null>(null);
  const expanded = schoolSettingsExpanded ?? (
    path.startsWith("/admin/settings/school") ||
    path.startsWith("/admin/settings/academic-functions") ||
    path.startsWith("/admin/grades-levels")
  );
  const inSettings = path === "/admin/settings" || path.startsWith("/admin/settings/") ||
    (canUseSettings && ["/admin/academic-calendar", "/admin/curricula", "/admin/grades-levels"].some((route) => path === route || path.startsWith(`${route}/`)));
  if (inSettings) {
    const settingsIcons: Record<string, typeof Settings> = {
      school: Landmark, services: Compass, directory: UsersRound, import: FileUp,
      exchange: ArrowLeftRight, calendar: CalendarDays, behaviour: Flag, security: ShieldCheck,
      terms: CalendarRange, billing: Wallet, integrations: Cable, guides: BookMarked,
      develop: Code2, curricula: Layers, cambridge: NotebookText, academic: GraduationCap,
    };
    return (
      <aside className={`sticky top-0 flex h-screen ${expanded ? "w-48" : "w-16"} shrink-0 flex-col overflow-y-auto border-r border-gray-200 bg-white px-2 py-4 lg:w-56`} aria-label="School settings navigation">
        <Link href="/" className="mb-4 flex items-center gap-3 rounded px-2 py-2 text-sm text-slate-600 hover:bg-slate-100" title="Back to app">
          <ArrowLeft className="size-4 shrink-0" /><span className={expanded ? "block" : "hidden lg:block"}>Back to app</span>
        </Link>
        <Link href="/admin/settings" className={`mb-2 flex items-center gap-3 rounded px-2 py-2 text-sm hover:bg-slate-100 ${path === "/admin/settings" ? "font-semibold text-blue-700" : "text-slate-700"}`} title="Settings overview">
          <Blocks className="size-4 shrink-0" /><span className={expanded ? "block" : "hidden lg:block"}>Settings overview</span>
        </Link>
        {settingsGroups.map((group) => (
          <div key={group.title} className="mb-3">
            <p className="hidden px-2 py-1 text-[10px] font-semibold uppercase text-slate-400 lg:block">{group.title}</p>
            {group.items.map((item) => {
              const Icon = settingsIcons[item.icon];
              const content = <><Icon className="size-4 shrink-0" /><span className={`${expanded ? "block" : "hidden lg:block"} truncate`}>{item.label}</span></>;
              const className = "flex items-center gap-3 rounded px-2 py-2 text-xs";
              if (item.icon === "school") {
                return (
                  <div key={item.label}>
                    <button type="button" aria-expanded={expanded} aria-controls="school-settings-submenu" title={item.label}
                      onClick={() => setSchoolSettingsExpanded(!expanded)}
                      className={`${className} w-full text-left text-slate-700 hover:bg-slate-100`}>
                      {content}
                      <ChevronDown className={`${expanded ? "block rotate-180" : "hidden lg:block"} ml-auto size-4 shrink-0`} aria-hidden="true" />
                    </button>
                    {expanded && (
                      <div id="school-settings-submenu" className="ml-4 border-l border-slate-100 pl-2">
                        {schoolSettingsItems.map((child) => child.href ? (
                          <Link key={child.label} href={child.href} title={child.title} aria-current={path === child.href ? "page" : undefined}
                            className={`block rounded px-2 py-2 text-xs leading-4 hover:bg-slate-100 ${path === child.href ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-700"}`}>
                            {child.label} {child.note && <span className="text-[10px] text-slate-400">({child.note})</span>}
                          </Link>
                        ) : (
                          <div key={child.label} title={`${child.label} — coming soon`} className="rounded px-2 py-2 text-xs leading-4 text-slate-400">
                            {child.label} <span className="text-[10px]">(coming soon)</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }
              return item.href ? (
                <Link key={item.label} href={item.href} title={item.label} aria-current={path === item.href ? "page" : undefined} className={`${className} hover:bg-slate-100 ${path === item.href ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-700"}`}>
                  {content}
                </Link>
              ) : (
                <div key={item.label} title={`${item.label} — coming soon`} aria-label={`${item.label} — coming soon`} className={`${className} text-slate-400`}>
                  {content}
                </div>
              );
            })}
          </div>
        ))}
      </aside>
    );
  }
  return (
    <aside className="w-16 lg:w-56 shrink-0 bg-white border-r border-gray-100 min-h-screen p-3 flex flex-col gap-4 sticky top-0 h-screen overflow-y-auto">
      <Link href="/" className="flex items-center gap-2 font-bold text-sm px-1">
        <GraduationCap className="size-6 shrink-0" />
        <span className="hidden lg:block truncate">{schoolName}</span>
      </Link>
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <span className="hidden lg:block text-[11px] font-light text-gray-400 px-2 uppercase">{g.title}</span>
          {g.items.map((it) => {
            const Icon = ICONS[it.icon];
            const active = it.href === "/" ? path === "/" : path.startsWith(it.href);
            return (
              <Link
                key={it.href}
                href={it.href}
                title={it.label}
                aria-current={active ? "page" : undefined}
                className={`nav-link flex items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-lamaSkyLight ${
                  active ? "bg-lamaSkyLight font-medium text-gray-900" : "text-gray-500"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span className="hidden lg:block">{it.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
      <form action="/api/logout" method="post" className="mt-auto">
        <button className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-sm text-gray-500 hover:bg-lamaSkyLight cursor-pointer">
          <LogOut className="size-4 shrink-0" />
          <span className="hidden lg:block">Logout</span>
        </button>
      </form>
    </aside>
  );
}
