import { expect, test, type Page } from "@playwright/test";

// Seeded demo accounts (prisma/seeds/seed.ts). Requires MULTI_TENANT_ENABLED=true on the server.
const PASSWORD = "Password123!";
const SCHOOL = "Schoolama International School";

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("School").selectOption({ label: SCHOOL });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
}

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
