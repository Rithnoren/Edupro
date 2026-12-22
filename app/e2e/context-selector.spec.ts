import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

// Seeded demo accounts (prisma/seeds/seed.ts). Requires MULTI_TENANT_ENABLED=true on the server.
const PASSWORD = "Password123!";
const SCHOOL = "Schoolama International School";

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  if (await page.getByLabel("School").count()) {
    await page.getByLabel("School").selectOption({ label: SCHOOL });
  }
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
}

test("multi-tenant login stays generic even when only one organization exists", async ({ page }) => {
  const database = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1);
  if (!/^edupro_e2e_test_[a-f0-9]{12}$/.test(database)) throw new Error("Use a dedicated e2e test database.");
  const prisma = new PrismaClient();
  try {
    expect(await prisma.organization.count({ where: { active: true } })).toBe(1);
    const school = await prisma.school.findFirstOrThrow({ where: { name: SCHOOL } });
    for (const path of ["/login", `/login?school=${encodeURIComponent(school.id)}`]) {
      await page.goto(path);
      await expect(page.getByLabel("School")).toHaveCount(0);
      await expect(page.getByText(SCHOOL)).toHaveCount(0);
    }
  } finally {
    await prisma.$disconnect();
  }
});

test("wrong password shows an error and stays on the login page", async ({ page }) => {
  // A dedicated account: failed sign-ins are rate limited per email, so do not use accounts other tests need.
  await signIn(page, "staff.sr@sample.school", "not-the-password");
  await expect(page.getByRole("alert").filter({ hasText: "Invalid email or password." })).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("a user with one campus goes straight to the app without a campus switcher", async ({ page }) => {
  await signIn(page, "pp.admin@sample.school");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("pp.admin@sample.school")).toBeVisible();
  await page.getByText("pp.admin@sample.school").click();
  await expect(page.getByRole("link", { name: "My Profile" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Switch campus" })).toHaveCount(0);
});

test("a user with several campuses chooses one, sees it applied and can switch", async ({ page }) => {
  await signIn(page, "admin1@sample.school");
  await expect(page).toHaveURL(/\/select-context/);
  await expect(page.getByRole("heading", { name: "Choose a campus" })).toBeVisible();

  await page.getByPlaceholder("Search schools and campuses...").fill("siem");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Phnom Penh Main Campus/ })).toHaveCount(0);

  await page.getByRole("button", { name: /Siem Reap Campus/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/admin/campus-settings");
  await expect(page.locator('input[name="name"]')).toHaveValue("Siem Reap Campus");

  await page.getByText("admin1@sample.school").click();
  await page.getByRole("link", { name: "Switch campus" }).click();
  await expect(page).toHaveURL(/\/select-context/);
  await page.getByRole("button", { name: /Phnom Penh Main Campus/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/admin/campus-settings");
  await expect(page.locator('input[name="name"]')).toHaveValue("Phnom Penh Main Campus");
});

test("multiple organizations use email sign-in without a public school list", async ({ page }) => {
  const database = new URL(process.env.DATABASE_URL ?? "").pathname.slice(1);
  if (!/^edupro_e2e_test_[a-f0-9]{12}$/.test(database)) throw new Error("Use a dedicated e2e test database.");
  const prisma = new PrismaClient();
  let otherOrganizationId: string | null = null;
  try {
    const other = await prisma.school.create({ data: { name: "Other organization school" } });
    otherOrganizationId = other.organizationId;
    if (!otherOrganizationId) throw new Error("Test school has no organization.");
    await page.goto("/login");
    await expect(page.getByLabel("School")).toHaveCount(0);
    await expect(page.getByText(other.name)).toHaveCount(0);
    await page.goto(`/login?school=${encodeURIComponent(other.id)}`);
    await expect(page.getByLabel("School")).toHaveCount(0);
    await expect(page.getByText(other.name)).toHaveCount(0);
    await signIn(page, "pp.admin@sample.school");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("pp.admin@sample.school")).toBeVisible();
  } finally {
    try {
      if (otherOrganizationId) {
        await prisma.organization.update({ where: { id: otherOrganizationId }, data: { active: false } });
      }
    } finally {
      await prisma.$disconnect();
    }
  }
});
