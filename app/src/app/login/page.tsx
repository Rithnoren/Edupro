import { prisma } from "@/lib/db";
import { multiTenantEnabled } from "@/lib/tenancy/flag";
import { profileOf, profileString, themeOf } from "@/lib/school-settings";
import LoginForm from "./LoginForm";

const messages: Record<string, string> = {
  invalid: "Invalid email or password.",
  locked: "Too many attempts. Try again in 15 minutes.",
  permissions: "Your account permissions changed or your account is inactive. Please sign in again.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; school?: string }>;
}) {
  const { error, next, school } = await searchParams;
  const records = multiTenantEnabled()
    ? []
    : await prisma.school.findMany({
        select: { id: true, name: true, logoUrl: true, settings: true },
        orderBy: { name: "asc" },
      });
  const schools = records.map((item) => {
    const profile = profileOf(item.settings);
    return {
      id: item.id,
      name: item.name,
      logo: profileString(profile, "schoolLogo") || item.logoUrl || "",
      message: profile.showLoginMessage === true ? profileString(profile, "loginMessage") : "",
      theme: themeOf(item.settings),
    };
  });
  const selected = schools.some((item) => item.id === school) ? school! : schools.length === 1 ? schools[0].id : "";
  return (
    <main className="min-h-screen bg-white">
      <LoginForm
        schools={schools}
        selected={selected}
        next={next}
        error={error ? (messages[error] ?? "Sign in failed.") : undefined}
      />
    </main>
  );
}
