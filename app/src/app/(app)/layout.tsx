import { getCtx } from "@/lib/auth/context";
import { prisma } from "@/lib/db";
import { canRead, isAdmin } from "@/lib/auth/permissions";
import { roleLabel } from "@/lib/auth/roles";
import Sidebar, { type NavGroup, type NavItem } from "@/components/layout/Sidebar";
import AccountMenu from "@/components/layout/AccountMenu";
import { Search } from "lucide-react";
import { profileOf, profileString, themeOf } from "@/lib/school-settings";

const MENU: NavItem[] = [
  { icon: "home", label: "Home", href: "/" },
  { icon: "teachers", label: "Teachers", href: "/teachers" },
  { icon: "students", label: "Students", href: "/students" },
  { icon: "parents", label: "Parents", href: "/parents" },
  { icon: "users", label: "Users", href: "/users" },
  { icon: "subjects", label: "Subjects", href: "/subjects" },
  { icon: "classes", label: "Classes", href: "/classes" },
  { icon: "lessons", label: "Lessons", href: "/lessons" },
  { icon: "exams", label: "Exams", href: "/exams" },
  { icon: "assignments", label: "Assignments", href: "/assignments" },
  { icon: "results", label: "Results", href: "/results" },
  { icon: "attendance", label: "Attendance", href: "/attendance" },
  { icon: "events", label: "Events", href: "/events" },
  { icon: "announcements", label: "Announcements", href: "/announcements" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  const school = await prisma.school.findUnique({ where: { id: ctx.schoolId } });

  const menu = MENU.filter((m) => m.href === "/" || canRead(ctx.role, m.href.split("/")[1]));
  const admin: NavItem[] = [];
  if (isAdmin(ctx.role)) {
    admin.push({ icon: "campuses", label: "School Profile", href: "/admin/campus-settings" });
    admin.push({ icon: "curricula", label: "Grades & Levels", href: "/admin/grades-levels" });
    admin.push({ icon: "curricula", label: "Curricula & Grading", href: "/admin/curricula" });
    admin.push({ icon: "events", label: "Academic Calendar", href: "/admin/academic-calendar" });
    admin.push({ icon: "finance", label: "Finance", href: "/admin/finance" });
  }
  if (ctx.role === "SUPER_ADMIN") {
    admin.push({ icon: "settings", label: "School Settings", href: "/admin/settings" });
  }
  const groups: NavGroup[] = [{ title: "Menu", items: menu }];
  if (admin.length) groups.push({ title: "Admin", items: admin });
  const profile = school ? profileOf(school.settings) : {};
  const navigationLogo = profileString(profile, "navigationLogo");

  const style = {
    "--brand-primary": school?.primaryColor,
    "--brand-accent": school?.accentColor,
  } as React.CSSProperties;

  return (
    <div className={`app-shell flex min-h-screen ${school && themeOf(school.settings) === "purple" ? "theme-purple" : ""}`} style={style}>
      <Sidebar groups={groups} schoolName={school?.name ?? "Schoolama"} canUseSettings={ctx.role === "SUPER_ADMIN"} />
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="flex items-center justify-between gap-4 px-4 py-3 bg-white border-b border-gray-100">
          {(navigationLogo || profile.showSchoolName !== false) && (
            <div className="flex min-w-0 items-center gap-2">
              {navigationLogo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={navigationLogo} alt="" className={profile.logoFormat === "wide" ? "h-8 max-w-40 object-contain" : "size-8 object-contain"} />
              )}
              {profile.showSchoolName !== false && <span className="truncate text-sm font-medium">{school?.name}</span>}
            </div>
          )}
          {canRead(ctx.role, "students") && <form action="/students" className="hidden md:flex items-center gap-2 text-xs rounded-full ring-1 ring-gray-300 px-3 py-1.5">
            <Search className="size-3.5" />
            <input name="q" placeholder="Search students..." className="outline-none w-48 bg-transparent" />
          </form>}
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-4">
            <AccountMenu email={ctx.email} role={roleLabel(ctx.role)} canSwitchContext={ctx.contextCount > 1} />
          </div>
        </header>
        <main className="flex-1 p-4">{children}</main>
      </div>
    </div>
  );
}
